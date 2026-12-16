package com.karateclub.local;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.karateclub.local.model.AthleteStatus;
import java.sql.Connection;
import java.time.LocalDate;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.UUID;

final class LocalCamps {
    private static final ObjectMapper JSON = new ObjectMapper();
    private final LocalDatabase database;
    private final UUID club, user;
    LocalCamps(LocalDatabase database, UUID club, UUID user) { this.database = database; this.club = club; this.user = user; }
    Object execute(String operation, JsonNode input) throws Exception {
        if (java.util.List.of("travel", "vehicle", "assign", "remove-vehicle").contains(operation)) return new LocalTravel(database, club, true).execute(operation, input);
        try (var connection = database.connect()) {
            if (operation.equals("list")) {
                var result = new ArrayList<ObjectNode>();
                try (var query = connection.prepareStatement("SELECT id FROM camp WHERE club_id=? ORDER BY start_date DESC,id")) {
                    query.setObject(1, club);
                    try (var rows = query.executeQuery()) { while (rows.next()) result.add((ObjectNode) detail(connection, rows.getObject(1, UUID.class), false).path("camp")); }
                }
                return result;
            }
            if (operation.equals("create")) return create(connection, input);
            UUID id = uuid(input, "id");
            if (operation.equals("detail")) return detail(connection, id, false);
            connection.setAutoCommit(false);
            try {
                var current = detail(connection, id, true);
                if (current.path("camp").path("revision").asLong() != input.path("revision").asLong(-1)) throw new IllegalStateException("Camp was changed");
                switch (operation) {
                    case "participant" -> participant(connection, id, input);
                    case "remove-participant" -> removeParticipant(connection, id, input);
                    case "room" -> room(connection, id, input);
                    case "remove-room" -> {
                        UUID room = uuid(input, "roomId");
                        if (occupied(connection, id, room, null) > 0) throw new IllegalStateException("Release occupants before removing room");
                        try (var query = connection.prepareStatement("DELETE FROM camp_room WHERE id=? AND camp_id=?")) {
                            query.setObject(1, room); query.setObject(2, id); if (query.executeUpdate() != 1) throw new IllegalStateException("Room unavailable");
                        }
                    }
                    case "exam", "create-exam" -> exam(connection, id, current.path("camp"), operation, input);
                    default -> throw new IllegalArgumentException("Unknown camp operation");
                }
                try (var query = connection.prepareStatement("UPDATE camp SET revision=revision+1 WHERE id=? AND club_id=? AND revision=?")) {
                    query.setObject(1, id); query.setObject(2, club); query.setLong(3, input.path("revision").asLong());
                    if (query.executeUpdate() != 1) throw new IllegalStateException("Camp was changed");
                }
                var result = detail(connection, id, false); connection.commit(); return result;
            } catch (Exception failure) { connection.rollback(); throw failure; }
        }
    }
    private ObjectNode create(Connection connection, JsonNode input) throws Exception {
        String title = text(input, "title", 255, true), location = text(input, "location", 500, false);
        var start = LocalDate.parse(input.path("startDate").asText()); var end = LocalDate.parse(input.path("endDate").asText());
        if (end.isBefore(start) || start.getYear() < 1900 || end.getYear() > 2100) throw new IllegalArgumentException("Invalid camp dates");
        UUID id = UUID.randomUUID();
        try (var query = connection.prepareStatement("INSERT INTO camp(id,club_id,title,start_date,end_date,location,camp_fee) VALUES (?,?,?,?,?,?,?)")) {
            query.setObject(1, id); query.setObject(2, club); query.setString(3, title); query.setObject(4, start); query.setObject(5, end); query.setString(6, location); query.setBigDecimal(7, money(input, "campFee")); query.executeUpdate();
        }
        return detail(connection, id, false);
    }
    private void participant(Connection connection, UUID camp, JsonNode input) throws Exception {
        UUID member = uuid(input, "athleteId"); BigDecimal fee = money(input, "feeAmount");
        if (!input.path("feePaid").isBoolean()) throw new IllegalArgumentException("Payment must be boolean");
        boolean exists;
        try (var query = connection.prepareStatement("SELECT fee_amount,fee_paid FROM camp_participant WHERE camp_id=? AND athlete_id=?")) {
            query.setObject(1, camp); query.setObject(2, member);
            try (var rows = query.executeQuery()) {
                exists = rows.next();
                if (exists && rows.getBoolean(2) && rows.getBigDecimal(1).compareTo(fee) != 0) throw new IllegalStateException("Clear payment before changing fee");
            }
        }
        if (!exists && new LocalMembers(database, club).get(member).status() != AthleteStatus.ACTIVE) throw new IllegalStateException("Select an active member");
        UUID room = input.hasNonNull("roomId") ? uuid(input, "roomId") : null;
        if (room != null) {
            try (var query = connection.prepareStatement("SELECT capacity FROM camp_room WHERE id=? AND camp_id=?")) {
                query.setObject(1, room); query.setObject(2, camp);
                try (var rows = query.executeQuery()) { if (!rows.next()) throw new IllegalStateException("Room unavailable"); if (occupied(connection, camp, room, member) >= rows.getInt(1)) throw new IllegalStateException("Room is full"); }
            }
        }
        String sql = exists ? "UPDATE camp_participant SET fee_amount=?,fee_paid=?,room_id=?,notes=? WHERE camp_id=? AND athlete_id=?" : "INSERT INTO camp_participant(fee_amount,fee_paid,room_id,notes,camp_id,athlete_id) VALUES (?,?,?,?,?,?)";
        try (var query = connection.prepareStatement(sql)) {
            query.setBigDecimal(1, fee); query.setBoolean(2, input.path("feePaid").booleanValue()); query.setObject(3, room); query.setString(4, text(input, "notes", 2000, false)); query.setObject(5, camp); query.setObject(6, member); query.executeUpdate();
        }
    }
    private void removeParticipant(Connection connection, UUID camp, JsonNode input) throws Exception {
        UUID member = uuid(input, "athleteId");
        try (var query = connection.prepareStatement("DELETE FROM camp_participant WHERE camp_id=? AND athlete_id=? AND fee_paid=FALSE")) {
            query.setObject(1, camp); query.setObject(2, member); if (query.executeUpdate() != 1) throw new IllegalStateException("Participant unavailable or fee paid");
        }
        try (var query = connection.prepareStatement("SELECT travel_data FROM camp WHERE id=?")) {
            query.setObject(1, camp);
            ObjectNode travel;
            try (var rows = query.executeQuery()) { rows.next(); travel = JSON.readValue(rows.getString(1), ObjectNode.class); }
            ((ObjectNode) travel.path("assignments")).remove(member.toString());
            try (var update = connection.prepareStatement("UPDATE camp SET travel_data=?,travel_revision=travel_revision+1 WHERE id=?")) { update.setString(1, travel.toString()); update.setObject(2, camp); update.executeUpdate(); }
        }
    }
    private void room(Connection connection, UUID camp, JsonNode input) throws Exception {
        UUID id = uuid(input, "roomId"); String name = text(input, "name", 100, true); var capacity = input.path("capacity");
        if (!capacity.isIntegralNumber() || !capacity.canConvertToInt() || capacity.intValue() < 1 || capacity.intValue() > 100) throw new IllegalArgumentException("Invalid room capacity");
        if (occupied(connection, camp, id, null) > capacity.intValue()) throw new IllegalStateException("Release occupants before reducing capacity");
        try (var query = connection.prepareStatement("SELECT id FROM camp_room WHERE camp_id=? AND LOWER(name)=LOWER(?) AND id<>?")) {
            query.setObject(1, camp); query.setString(2, name); query.setObject(3, id); try (var rows = query.executeQuery()) { if (rows.next()) throw new IllegalStateException("Room name already exists"); }
        }
        boolean exists;
        try (var query = connection.prepareStatement("SELECT camp_id FROM camp_room WHERE id=?")) {
            query.setObject(1, id); try (var rows = query.executeQuery()) { exists = rows.next(); if (exists && !camp.equals(rows.getObject(1, UUID.class))) throw new IllegalStateException("Room belongs to another camp"); }
        }
        String sql = exists ? "UPDATE camp_room SET name=?,capacity=?,notes=? WHERE id=? AND camp_id=?" : "INSERT INTO camp_room(name,capacity,notes,id,camp_id) VALUES (?,?,?,?,?)";
        try (var query = connection.prepareStatement(sql)) { query.setString(1, name); query.setInt(2, capacity.intValue()); query.setString(3, text(input, "notes", 2000, false)); query.setObject(4, id); query.setObject(5, camp); query.executeUpdate(); }
    }
    private void exam(Connection connection, UUID id, JsonNode camp, String operation, JsonNode input) throws Exception {
        UUID exam;
        if (operation.equals("create-exam")) {
            if (!camp.path("examId").isNull()) throw new IllegalStateException("Camp already has an exam");
            var date = LocalDate.parse(input.path("examDate").asText()); checkExamDate(camp, date);
            exam = UUID.fromString(new LocalExams(database, club, user).create(connection, input).path("exam").path("id").asText());
        } else {
            exam = input.hasNonNull("examId") ? uuid(input, "examId") : null;
            if (exam != null) try (var query = connection.prepareStatement("SELECT exam_date FROM belt_exam WHERE id=? AND club_id=?")) {
                query.setObject(1, exam); query.setObject(2, club);
                try (var rows = query.executeQuery()) { if (!rows.next()) throw new IllegalStateException("Exam unavailable"); checkExamDate(camp, rows.getObject(1, LocalDate.class)); }
            }
        }
        try (var query = connection.prepareStatement("UPDATE camp SET exam_id=? WHERE id=?")) { query.setObject(1, exam); query.setObject(2, id); query.executeUpdate(); }
    }
    private static void checkExamDate(JsonNode camp, LocalDate date) {
        if (date.isBefore(LocalDate.parse(camp.path("startDate").asText())) || date.isAfter(LocalDate.parse(camp.path("endDate").asText()))) throw new IllegalArgumentException("Exam must take place during camp");
    }
    private ObjectNode detail(Connection connection, UUID id, boolean lock) throws Exception {
        var result = JSON.createObjectNode();
        try (var query = connection.prepareStatement("SELECT * FROM camp WHERE id=? AND club_id=?" + (lock ? " FOR UPDATE" : ""))) {
            query.setObject(1, id); query.setObject(2, club);
            try (var rows = query.executeQuery()) {
                if (!rows.next()) throw new IllegalStateException("Camp unavailable");
                var camp = result.putObject("camp").put("id", id.toString()).put("clubId", club.toString()).put("title", rows.getString("title")).put("location", rows.getString("location")).put("startDate", rows.getObject("start_date", LocalDate.class).toString()).put("endDate", rows.getObject("end_date", LocalDate.class).toString()).put("campFee", rows.getBigDecimal("camp_fee")).put("revision", rows.getLong("revision"));
                var exam = rows.getObject("exam_id", UUID.class); if (exam == null) camp.putNull("examId"); else camp.put("examId", exam.toString());
            }
        }
        var people = result.putArray("participants");
        try (var query = connection.prepareStatement("SELECT p.*,a.first_name,a.middle_name,a.last_name FROM camp_participant p JOIN athletes a ON a.id=p.athlete_id WHERE p.camp_id=? ORDER BY a.last_name,a.first_name,a.id")) {
            query.setObject(1, id);
            try (var rows = query.executeQuery()) { while (rows.next()) {
                String middle = rows.getString("middle_name");
                var person = people.addObject().put("athleteId", rows.getObject("athlete_id").toString()).put("name", rows.getString("first_name") + " " + (middle == null || middle.isBlank() ? "" : middle + " ") + rows.getString("last_name")).put("feeAmount", rows.getBigDecimal("fee_amount")).put("feePaid", rows.getBoolean("fee_paid")).put("notes", rows.getString("notes"));
                var room = rows.getObject("room_id", UUID.class); if (room == null) person.putNull("roomId"); else person.put("roomId", room.toString());
            } }
        }
        var rooms = result.putArray("rooms");
        try (var query = connection.prepareStatement("SELECT * FROM camp_room WHERE camp_id=? ORDER BY name,id")) {
            query.setObject(1, id); try (var rows = query.executeQuery()) { while (rows.next()) rooms.addObject().put("id", rows.getObject("id").toString()).put("name", rows.getString("name")).put("capacity", rows.getInt("capacity")).put("notes", rows.getString("notes")); }
        }
        return result;
    }
    private static int occupied(Connection connection, UUID camp, UUID room, UUID except) throws Exception {
        try (var query = connection.prepareStatement("SELECT COUNT(*) FROM camp_participant WHERE camp_id=? AND room_id=? AND (? IS NULL OR athlete_id<>?)")) {
            query.setObject(1, camp); query.setObject(2, room); query.setObject(3, except); query.setObject(4, except); try (var rows = query.executeQuery()) { rows.next(); return rows.getInt(1); }
        }
    }
    private static BigDecimal money(JsonNode input, String field) {
        var value = input.path(field);
        if (!value.isNumber() || value.decimalValue().signum() < 0 || value.decimalValue().compareTo(new BigDecimal("9999999999.99")) > 0 || value.decimalValue().stripTrailingZeros().scale() > 2) throw new IllegalArgumentException("Invalid camp fee");
        return value.decimalValue();
    }
    private static String text(JsonNode input, String field, int maximum, boolean required) {
        String value = input.path(field).asText("").strip();
        if ((required && value.isBlank()) || value.length() > maximum) throw new IllegalArgumentException("Invalid camp details");
        return value;
    }
    private static UUID uuid(JsonNode input, String field) { return UUID.fromString(input.path(field).asText()); }
}
