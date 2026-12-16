package com.karateclub.local;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.karateclub.local.model.BeltRank;
import com.karateclub.local.model.AthleteStatus;
import java.sql.Connection;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;

final class LocalExams {
    private static final ObjectMapper JSON = new ObjectMapper();
    private final LocalDatabase database;
    private final UUID club, user;
    LocalExams(LocalDatabase database, UUID club, UUID user) { this.database = database; this.club = club; this.user = user; }
    Object execute(String operation, JsonNode input) throws Exception {
        if (operation.equals("list")) {
            var exams = new ArrayList<ObjectNode>();
            try (var connection = database.connect(); var query = connection.prepareStatement("SELECT id FROM belt_exam WHERE club_id=? ORDER BY exam_date DESC,id")) {
                query.setObject(1, club);
                try (var rows = query.executeQuery()) { while (rows.next()) exams.add((ObjectNode) detail(connection, rows.getObject(1, UUID.class), false).path("exam")); }
            }
            return exams;
        }
        if (operation.equals("create")) return create(input);
        UUID id = UUID.fromString(input.path("id").asText());
        try (var connection = database.connect()) {
            connection.setAutoCommit(false);
            try {
                var detail = detail(connection, id, !operation.equals("detail"));
                if (operation.equals("detail")) { connection.commit(); return detail; }
                var exam = detail.path("exam");
                if (input.path("revision").asLong(-1) != exam.path("revision").asLong()) throw new IllegalStateException("Exam was changed");
                if (!operation.equals("payment") && !exam.path("completedAt").isNull()) throw new IllegalStateException("Exam is completed");
                var data = stored(connection, id);
                var participants = (ObjectNode) data.path("participants");
                var prices = (ObjectNode) data.path("prices");
                switch (operation) {
                    case "price" -> {
                        String rank = BeltRank.valueOf(input.path("rank").asText()).name();
                        var price = JSON.createObjectNode();
                        for (String field : List.of("examFee", "beltPrice")) {
                            var value = input.path(field);
                            if (!value.isNumber() || value.decimalValue().signum() < 0 || value.decimalValue().compareTo(new java.math.BigDecimal("1000000")) > 0 || value.decimalValue().stripTrailingZeros().scale() > 2) throw new IllegalArgumentException("Invalid exam price");
                            String mark = field.equals("examFee") ? "examPaid" : "beltPaid";
                            for (var person : participants) if (person.path("targetRank").asText().equals(rank) && person.path(mark).asBoolean() && prices.path(rank).path(field).decimalValue().compareTo(value.decimalValue()) != 0) throw new IllegalStateException("Clear payment marks before changing price");
                            price.set(field, value);
                        }
                        prices.set(rank, price);
                    }
                    case "participant" -> {
                        String member = uuid(input, "athleteId");
                        var athlete = new LocalMembers(database, club).get(UUID.fromString(member));
                        BeltRank current = rank(athlete.profileData()), target = BeltRank.valueOf(input.path("targetRank").asText());
                        if (athlete.status() != AthleteStatus.ACTIVE || target.compareTo(current) <= 0 || !prices.has(target.name())) throw new IllegalArgumentException("Select active member and higher priced rank");
                        var previous = participants.get(member);
                        if (previous == null || !previous.path("targetRank").asText().equals(target.name())) {
                            unpaid(previous);
                            participants.set(member, JSON.createObjectNode().put("rankBeforeExam", current.name()).put("targetRank", target.name()).put("examPaid", false).put("beltPaid", false).putNull("outcome"));
                        }
                    }
                    case "remove" -> { String member = uuid(input, "athleteId"); unpaid(participant(participants, member)); participants.remove(member); }
                    case "payment" -> {
                        var person = participant(participants, uuid(input, "athleteId"));
                        for (String field : List.of("examPaid", "beltPaid")) {
                            if (!input.path(field).isBoolean()) throw new IllegalArgumentException("Payment must be boolean");
                            person.put(field, input.path(field).booleanValue());
                        }
                    }
                    case "complete" -> complete(connection, id, exam, participants, input);
                    default -> throw new IllegalArgumentException("Unknown exam operation");
                }
                try (var query = connection.prepareStatement("UPDATE belt_exam SET exam_data=?,revision=revision+1 WHERE id=? AND club_id=? AND revision=?")) {
                    query.setString(1, data.toString()); query.setObject(2, id); query.setObject(3, club); query.setLong(4, input.path("revision").asLong());
                    if (query.executeUpdate() != 1) throw new IllegalStateException("Exam was changed");
                }
                var result = detail(connection, id, false); connection.commit(); return result;
            } catch (Exception failure) { connection.rollback(); throw failure; }
        }
    }
    private ObjectNode create(JsonNode input) throws Exception {
        try (var connection = database.connect()) { return create(connection, input); }
    }
    ObjectNode create(Connection connection, JsonNode input) throws Exception {
        String title = input.path("title").asText().strip(), location = input.path("location").asText("").strip();
        var date = LocalDate.parse(input.path("examDate").asText());
        if (title.isBlank() || title.length() > 255 || location.length() > 500 || date.getYear() < 1900 || date.getYear() > 2100) throw new IllegalArgumentException("Invalid exam details");
        UUID id = UUID.randomUUID();
        try (var query = connection.prepareStatement("INSERT INTO belt_exam(id,club_id,title,exam_date,location,exam_data) VALUES (?,?,?,?,?,?)")) {
            query.setObject(1, id); query.setObject(2, club); query.setString(3, title); query.setObject(4, date); query.setString(5, location); query.setString(6, "{\"prices\":{},\"participants\":{}}"); query.executeUpdate();
            return detail(connection, id, false);
        }
    }
    private ObjectNode detail(Connection connection, UUID id, boolean lock) throws Exception {
        try (var query = connection.prepareStatement("SELECT * FROM belt_exam WHERE id=? AND club_id=?" + (lock ? " FOR UPDATE" : ""))) {
            query.setObject(1, id); query.setObject(2, club);
            try (var rows = query.executeQuery()) {
                if (!rows.next()) throw new IllegalStateException("Exam unavailable");
                var data = JSON.readValue(rows.getString("exam_data"), ObjectNode.class);
                var result = JSON.createObjectNode();
                var exam = result.putObject("exam").put("id", id.toString()).put("clubId", club.toString()).put("title", rows.getString("title")).put("location", rows.getString("location")).put("examDate", rows.getObject("exam_date", LocalDate.class).toString()).put("revision", rows.getLong("revision"));
                var completed = rows.getObject("completed_at", OffsetDateTime.class);
                if (completed == null) exam.putNull("completedAt"); else exam.put("completedAt", completed.toString());
                result.set("prices", data.path("prices")); var people = result.putArray("participants");
                var fields = data.path("participants").fields();
                while (fields.hasNext()) {
                    var field = fields.next();
                    try (var member = connection.prepareStatement("SELECT first_name,middle_name,last_name,profile_data FROM athletes WHERE id=? AND club_id=?")) {
                        member.setObject(1, UUID.fromString(field.getKey())); member.setObject(2, club);
                        try (var person = member.executeQuery()) {
                            if (!person.next()) throw new IllegalStateException("Member unavailable");
                            String middle = person.getString(2);
                            people.add(((ObjectNode) field.getValue()).deepCopy().put("athleteId", field.getKey()).put("name", person.getString(1) + " " + (middle == null ? "" : middle + " ") + person.getString(3)).put("currentRank", rank(person.getString(4)).name()));
                        }
                    }
                }
                return result;
            }
        }
    }
    private void complete(Connection connection, UUID id, JsonNode exam, ObjectNode people, JsonNode input) throws Exception {
        if (LocalDate.parse(exam.path("examDate").asText()).isAfter(LocalDate.now(ZoneId.of("Europe/Sofia")))) throw new IllegalStateException("Exam date has not arrived");
        var results = input.path("results"); var seen = new HashSet<String>();
        if (!results.isArray() || results.size() != people.size() || people.isEmpty()) throw new IllegalArgumentException("Every participant needs a result");
        for (var result : results) {
            String member = uuid(result, "athleteId"), outcome = result.path("outcome").asText();
            if (!seen.add(member) || !List.of("PASSED", "FAILED", "ABSENT").contains(outcome)) throw new IllegalArgumentException("Invalid or repeated exam result");
            var person = participant(people, member);
            try (var query = connection.prepareStatement("SELECT profile_data FROM athletes WHERE id=? AND club_id=? FOR UPDATE")) {
                query.setObject(1, UUID.fromString(member)); query.setObject(2, club);
                ObjectNode profile;
                try (var rows = query.executeQuery()) { if (!rows.next()) throw new IllegalStateException("Member unavailable"); profile = JSON.readValue(rows.getString(1), ObjectNode.class); }
                var previous = BeltRank.valueOf(profile.path("beltRank").asText("WHITE")); var target = BeltRank.valueOf(person.path("targetRank").asText());
                if (outcome.equals("PASSED") && target.compareTo(previous) <= 0) throw new IllegalStateException("Target rank is no longer higher");
                person.put("rankBeforeExam", previous.name()).put("outcome", outcome);
                try (var insert = connection.prepareStatement("INSERT INTO belt_exam_result(exam_id,athlete_id,rank_before,target_rank,outcome) VALUES (?,?,?,?,?)")) {
                    insert.setObject(1, id); insert.setObject(2, UUID.fromString(member)); insert.setString(3, previous.name()); insert.setString(4, target.name()); insert.setString(5, outcome); insert.executeUpdate();
                }
                if (outcome.equals("PASSED")) {
                    profile.put("beltRank", target.name());
                    try (var update = connection.prepareStatement("UPDATE athletes SET profile_data=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=?")) { update.setString(1, profile.toString()); update.setObject(2, UUID.fromString(member)); update.executeUpdate(); }
                }
            }
        }
        try (var update = connection.prepareStatement("UPDATE belt_exam SET completed_at=CURRENT_TIMESTAMP,completed_by=? WHERE id=?")) { update.setObject(1, user); update.setObject(2, id); update.executeUpdate(); }
    }
    private ObjectNode stored(Connection connection, UUID id) throws Exception {
        try (var query = connection.prepareStatement("SELECT exam_data FROM belt_exam WHERE id=? AND club_id=?")) {
            query.setObject(1, id); query.setObject(2, club); try (var rows = query.executeQuery()) { if (!rows.next()) throw new IllegalStateException("Exam unavailable"); return JSON.readValue(rows.getString(1), ObjectNode.class); }
        }
    }
    private static ObjectNode participant(ObjectNode people, String id) { if (!people.has(id)) throw new IllegalStateException("Participant unavailable"); return (ObjectNode) people.path(id); }
    private static void unpaid(JsonNode person) { if (person != null && (person.path("examPaid").asBoolean() || person.path("beltPaid").asBoolean())) throw new IllegalStateException("Clear payment marks before changing participant"); }
    private static BeltRank rank(String profile) throws Exception { return BeltRank.valueOf(JSON.readTree(profile).path("beltRank").asText("WHITE")); }
    private static String uuid(JsonNode input, String field) { return UUID.fromString(input.path(field).asText()).toString(); }
}
