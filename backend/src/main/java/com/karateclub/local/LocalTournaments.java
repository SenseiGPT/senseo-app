package com.karateclub.local;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.sql.ResultSet;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

final class LocalTournaments {
    private static final ObjectMapper JSON = new ObjectMapper();
    private final LocalDatabase database;
    private final UUID club;
    LocalTournaments(LocalDatabase database, UUID club) { this.database = database; this.club = club; }
    record Tournament(UUID id, String name, String tournamentDate, String location, String tournamentType,
                      String organizer, String preparationNotes, String postNotes, int totalEntries, int attendedCount, String createdAt) {}

    Object execute(String operation, JsonNode input) throws Exception {
        return switch (operation) {
            case "travel", "vehicle", "assign", "remove-vehicle" -> new LocalTravel(database, club).execute(operation, input);
            case "list" -> list();
            case "get" -> get(uuid(input, "id"));
            case "create" -> create(input);
            case "entries" -> { get(uuid(input, "id")); yield entries("e.tournament_id", uuid(input, "id")); }
            case "history" -> { new LocalMembers(database, club).get(uuid(input, "member")); yield entries("e.athlete_id", uuid(input, "member")); }
            case "add-entry" -> add(input);
            case "update-entry" -> update(input);
            case "remove-entry" -> remove(input);
            default -> throw new IllegalArgumentException("Unknown tournament operation");
        };
    }

    private List<Tournament> list() throws Exception {
        var result = new ArrayList<Tournament>();
        try (var connection = database.connect(); var query = connection.prepareStatement("SELECT * FROM tournament WHERE club_id=? ORDER BY event_date DESC,id")) {
            query.setObject(1, club);
            try (var rows = query.executeQuery()) {
                while (rows.next()) {
                    UUID id = rows.getObject("id", UUID.class);
                    var entries = entries("e.tournament_id", id);
                    result.add(new Tournament(id, rows.getString("name"), rows.getObject("event_date", LocalDate.class).toString(),
                        rows.getString("location"), rows.getString("tournament_type"), rows.getString("organizer"), rows.getString("preparation_notes"),
                        rows.getString("post_notes"), entries.size(), (int) entries.stream().filter(item -> item.path("attended").asBoolean()).count(),
                        rows.getObject("created_at", OffsetDateTime.class).toString()));
                }
            }
        }
        return result;
    }

    private Tournament get(UUID id) throws Exception {
        return list().stream().filter(item -> item.id().equals(id)).findFirst().orElseThrow(() -> new IllegalStateException("Tournament unavailable"));
    }

    private Tournament create(JsonNode input) throws Exception {
        String name = text(input, "name", 255);
        if (name.isBlank()) throw new IllegalArgumentException("Tournament name is required");
        var date = LocalDate.parse(input.path("tournamentDate").asText());
        if (date.getYear() < 1900 || date.getYear() > 2100) throw new IllegalArgumentException("Invalid tournament date");
        String type = input.path("tournamentType").asText("LOCAL");
        if (!List.of("LOCAL", "REGIONAL", "NATIONAL", "INTERNATIONAL", "WORLD").contains(type)) throw new IllegalArgumentException("Invalid tournament type");
        UUID id = UUID.randomUUID();
        try (var connection = database.connect(); var query = connection.prepareStatement("INSERT INTO tournament(id,club_id,name,event_date,location,tournament_type,organizer,preparation_notes,post_notes) VALUES (?,?,?,?,?,?,?,?,?)")) {
            query.setObject(1, id); query.setObject(2, club); query.setString(3, name); query.setObject(4, date);
            query.setString(5, text(input, "location", 500)); query.setString(6, type); query.setString(7, text(input, "organizer", 500));
            query.setString(8, text(input, "preparationNotes", 12000)); query.setString(9, text(input, "postNotes", 12000)); query.executeUpdate();
        }
        return get(id);
    }

    private List<ObjectNode> entries(String column, UUID value) throws Exception {
        var result = new ArrayList<ObjectNode>();
        try (var connection = database.connect(); var query = connection.prepareStatement(
                "SELECT e.*,a.first_name,a.middle_name,a.last_name,t.name,t.event_date FROM tournament_entry e JOIN tournament t ON t.id=e.tournament_id "
                + "JOIN athletes a ON a.id=e.athlete_id WHERE t.club_id=? AND " + column + "=? ORDER BY t.event_date DESC,a.last_name,a.first_name,e.id")) {
            query.setObject(1, club); query.setObject(2, value);
            try (var rows = query.executeQuery()) { while (rows.next()) result.add(entry(rows)); }
        }
        return result;
    }

    private ObjectNode add(JsonNode input) throws Exception {
        UUID tournament = uuid(input, "id"), member = uuid(input, "athleteId"), id = UUID.randomUUID();
        var event = get(tournament);
        if (LocalDate.parse(event.tournamentDate()).isBefore(LocalDate.now())) throw new IllegalStateException("Tournament has ended");
        var athlete = new LocalMembers(database, club).get(member);
        if (athlete.status() != com.karateclub.local.model.AthleteStatus.ACTIVE) throw new IllegalStateException("Member is inactive");
        var data = patch(JSON.createObjectNode().put("attended", false), input);
        try (var connection = database.connect(); var query = connection.prepareStatement("INSERT INTO tournament_entry(id,tournament_id,athlete_id,entry_data) VALUES (?,?,?,?)")) {
            query.setObject(1, id); query.setObject(2, tournament); query.setObject(3, member); query.setString(4, data.toString()); query.executeUpdate();
        }
        return entries("e.tournament_id", tournament).stream().filter(item -> item.path("id").asText().equals(id.toString())).findFirst().orElseThrow();
    }

    private ObjectNode update(JsonNode input) throws Exception {
        UUID tournament = uuid(input, "id"), id = uuid(input, "entryId");
        var current = entries("e.tournament_id", tournament).stream().filter(item -> item.path("id").asText().equals(id.toString())).findFirst().orElseThrow();
        var data = current.deepCopy();
        for (String field : List.of("id","revision","tournamentId","tournamentName","tournamentDate","athleteId","athleteFullName","createdAt")) data.remove(field);
        data = patch(data, input);
        try (var connection = database.connect(); var query = connection.prepareStatement("UPDATE tournament_entry SET entry_data=?,revision=revision+1 WHERE id=? AND tournament_id=? AND revision=?")) {
            query.setString(1, data.toString()); query.setObject(2, id); query.setObject(3, tournament); query.setLong(4, input.path("revision").asLong(-1));
            if (query.executeUpdate() != 1) throw new IllegalStateException("Tournament entry was changed");
        }
        return entries("e.tournament_id", tournament).stream().filter(item -> item.path("id").asText().equals(id.toString())).findFirst().orElseThrow();
    }

    private Object remove(JsonNode input) throws Exception {
        UUID tournament = uuid(input, "id");
        if (LocalDate.parse(get(tournament).tournamentDate()).isBefore(LocalDate.now())) throw new IllegalStateException("Tournament has ended");
        try (var connection = database.connect()) {
            connection.setAutoCommit(false);
            try {
                try (var query = connection.prepareStatement("SELECT travel_data FROM tournament WHERE id=? AND club_id=? FOR UPDATE")) {
                    query.setObject(1, tournament); query.setObject(2, club);
                    ObjectNode travel;
                    try (var rows = query.executeQuery()) { if (!rows.next()) throw new IllegalStateException("Tournament unavailable"); travel = JSON.readValue(rows.getString(1), ObjectNode.class); }
                    try (var entry = connection.prepareStatement("SELECT athlete_id FROM tournament_entry WHERE id=? AND tournament_id=?")) {
                        entry.setObject(1, uuid(input, "entryId")); entry.setObject(2, tournament);
                        try (var rows = entry.executeQuery()) { if (!rows.next()) throw new IllegalStateException("Tournament entry unavailable"); ((ObjectNode) travel.path("assignments")).remove(rows.getObject(1).toString()); }
                    }
                    try (var update = connection.prepareStatement("UPDATE tournament SET travel_data=?,travel_revision=travel_revision+1 WHERE id=?")) {
                        update.setString(1, travel.toString()); update.setObject(2, tournament); update.executeUpdate();
                    }
                }
                try (var query = connection.prepareStatement("DELETE FROM tournament_entry WHERE id=? AND tournament_id=?")) {
                    query.setObject(1, uuid(input, "entryId")); query.setObject(2, tournament);
                    if (query.executeUpdate() != 1) throw new IllegalStateException("Tournament entry unavailable");
                }
                connection.commit();
            } catch (Exception failure) { connection.rollback(); throw failure; }
        }
        return java.util.Map.of("removed", true);
    }

    private static ObjectNode patch(ObjectNode target, JsonNode input) {
        for (String field : List.of("weightCategory", "ageCategory", "placement", "notesBefore", "notesDuring", "notesAfter")) {
            if (input.has(field)) {
                String value = text(input, field, field.startsWith("notes") ? 12000 : 100);
                if (field.equals("ageCategory") && !value.isEmpty() && !List.of("U8","U10","U12","U14","U16","U18","MEN","WOMEN","VETERAN","SECOND_DIVISION","U21","SENIOR","MASTER").contains(value)) throw new IllegalArgumentException("Invalid age category");
                if (field.equals("weightCategory") && !value.isEmpty() && !List.of("U20","U25","U30","U35","U40","U45","U50","U55","U60","U65","U70","U75","U80","U85","U90","OVER90","U48","U53","U58","U63","U70W","OVER70W","OPEN").contains(value)) throw new IllegalArgumentException("Invalid weight category");
                target.put(field, value);
            }
        }
        if (input.has("attended")) {
            if (!input.path("attended").isBoolean()) throw new IllegalArgumentException("Attendance must be boolean");
            target.put("attended", input.path("attended").asBoolean());
        }
        return target;
    }
    private static ObjectNode entry(ResultSet rows) throws Exception {
        String middle = rows.getString("middle_name");
        return JSON.readValue(rows.getString("entry_data"), ObjectNode.class).put("id", rows.getObject("id").toString())
            .put("revision", rows.getLong("revision")).put("tournamentId", rows.getObject("tournament_id").toString()).put("tournamentName", rows.getString("name"))
            .put("tournamentDate", rows.getObject("event_date", LocalDate.class).toString()).put("athleteId", rows.getObject("athlete_id").toString())
            .put("athleteFullName", rows.getString("first_name") + " " + (middle == null ? "" : middle + " ") + rows.getString("last_name"))
            .put("createdAt", rows.getObject("created_at", OffsetDateTime.class).toString());
    }
    private static UUID uuid(JsonNode input, String field) { return UUID.fromString(input.path(field).asText()); }
    private static String text(JsonNode input, String field, int maximum) {
        String text = input.path(field).asText("").strip();
        if (text.length() > maximum) throw new IllegalArgumentException("Tournament field is too long");
        return text;
    }
}
