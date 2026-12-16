package com.karateclub.local;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.karateclub.local.model.AthleteStatus;
import com.karateclub.local.model.BeltRank;
import com.karateclub.local.model.GuardianRelation;
import com.karateclub.local.model.ProgramGroup;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.Period;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

final class LocalMemberProfiles {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final List<String> FIELDS = List.of("phone", "email", "address", "gender", "beltRank",
        "emergencyContactName", "emergencyContactPhone", "generalNotes", "weightKg");
    private final LocalDatabase database;
    private final LocalMembers members;
    private final UUID club;

    LocalMemberProfiles(LocalDatabase database, UUID clubId) {
        this.database = database;
        this.club = clubId;
        members = new LocalMembers(database, clubId);
    }

    JsonNode get(UUID id) throws Exception { return response(members.get(id)); }

    record Page(List<JsonNode> items, boolean hasNext) {}
    Page list(int page) throws Exception {
        var records = members.list("", page);
        var rows = new ArrayList<JsonNode>();
        for (var member : records.items()) rows.add(response(member));
        return new Page(rows, records.hasNext());
    }

    JsonNode save(UUID id, JsonNode input) throws Exception {
        var previous = id == null ? null : members.get(id);
        var birth = LocalDate.parse(input.path("dateOfBirth").asText());
        String group = input.path("programGroup").asText("");
        var fields = new LocalMembers.Input(input.path("firstName").asText(), input.path("middleName").asText(null),
            input.path("lastName").asText(), birth, !group.isBlank() ? ProgramGroup.valueOf(group)
            : previous == null ? ProgramGroup.SMALL_GROUP : previous.group(), previous == null ? AthleteStatus.ACTIVE : previous.status());
        var details = previous == null ? JSON.createObjectNode().put("beltRank", "WHITE") : JSON.readValue(previous.profileData(), com.fasterxml.jackson.databind.node.ObjectNode.class);
        for (String field : FIELDS) {
            if (!input.has(field)) continue;
            if (field.equals("weightKg")) {
                var weight = input.path(field);
                if (weight.isNull()) details.remove(field);
                else if (weight.isNumber() && weight.asDouble() >= 0 && weight.asDouble() <= 1000) details.set(field, weight);
                else throw new IllegalArgumentException("Invalid weight");
            } else {
                String value = text(input, field, field.equals("generalNotes") ? 12000 : 500);
                if (field.equals("beltRank") && value != null) BeltRank.valueOf(value);
                if (field.equals("gender") && value != null && !List.of("MALE", "FEMALE").contains(value)) throw new IllegalArgumentException("Invalid gender");
                if (value == null) details.remove(field); else details.put(field, value);
            }
        }
        String personalId = text(input, "personalId", 10);
        if (personalId != null && !personalId.matches("[0-9]{10}")) throw new IllegalArgumentException("Invalid personal ID");
        String joined = text(input, "clubJoinDate", 10);
        var guardians = input.path("guardians");
        if (id == null && (guardians.size() > 25 || (Period.between(birth, LocalDate.now()).getYears() < 18 && guardians.isEmpty()))) {
            throw new IllegalArgumentException("A minor member requires a guardian");
        }
        try (var connection = database.connect()) {
            connection.setAutoCommit(false);
            try {
                if (previous == null) id = members.create(connection, fields);
                else members.update(connection, id, input.path("revision").asLong(-1), fields);
                try (var query = connection.prepareStatement("UPDATE athletes SET personal_id=?,profile_data=?,joined_date=? WHERE id=?")) {
                    query.setString(1, personalId);
                    query.setString(2, details.toString());
                    query.setObject(3, joined != null ? LocalDate.parse(joined) : previous != null ? LocalDate.parse(previous.joinedDate()) : LocalDate.now());
                    query.setObject(4, id);
                    query.executeUpdate();
                }
                if (previous == null) for (JsonNode guardian : guardians) saveGuardian(connection, id, null, guardian);
                connection.commit();
            } catch (Exception failure) { connection.rollback(); throw failure; }
        }
        return get(id);
    }

    record Guardian(UUID id, long revision, String fullName, String relation, String phone, String email, boolean primaryContact) {}
    List<Guardian> guardians(UUID member) throws SQLException {
        members.get(member);
        var result = new ArrayList<Guardian>();
        try (var connection = database.connect(); var query = connection.prepareStatement(
                "SELECT * FROM guardian WHERE athlete_id=? ORDER BY primary_contact DESC,full_name,id")) {
            query.setObject(1, member);
            try (var rows = query.executeQuery()) {
                while (rows.next()) result.add(new Guardian(rows.getObject("id", UUID.class), rows.getLong("revision"), rows.getString("full_name"),
                    rows.getString("relation"), rows.getString("phone"), rows.getString("email"), rows.getBoolean("primary_contact")));
            }
        }
        return result;
    }

    Guardian saveGuardian(UUID member, UUID guardian, JsonNode input) throws Exception {
        members.get(member);
        try (var connection = database.connect()) {
            connection.setAutoCommit(false);
            try {
                guardian = saveGuardian(connection, member, guardian, input);
                connection.commit();
            } catch (Exception failure) { connection.rollback(); throw failure; }
        }
        UUID saved = guardian;
        return guardians(member).stream().filter(item -> item.id().equals(saved)).findFirst().orElseThrow();
    }

    private static UUID saveGuardian(Connection connection, UUID member, UUID guardian, JsonNode input) throws SQLException {
        boolean create = guardian == null;
        if (create) guardian = UUID.randomUUID();
        String name = text(input, "fullName", 240);
        if (name == null) throw new IllegalArgumentException("Guardian name is required");
        var relation = GuardianRelation.valueOf(input.path("relation").asText());
        boolean primary = input.path("primaryContact").asBoolean();
        String sql = create ? "INSERT INTO guardian(full_name,relation,phone,email,primary_contact,athlete_id,id) VALUES (?,?,?,?,?,?,?)"
            : "UPDATE guardian SET full_name=?,relation=?,phone=?,email=?,primary_contact=?,revision=revision+1 WHERE athlete_id=? AND id=? AND revision=?";
        try (var query = connection.prepareStatement(sql)) {
            query.setString(1, name);
            query.setString(2, relation.name());
            query.setString(3, text(input, "phone", 80));
            query.setString(4, text(input, "email", 250));
            query.setBoolean(5, primary);
            query.setObject(6, member);
            query.setObject(7, guardian);
            if (!create) query.setLong(8, input.path("revision").asLong(-1));
            if (query.executeUpdate() != 1) throw new IllegalStateException("Guardian was changed or removed");
        }
        if (primary) try (var query = connection.prepareStatement("UPDATE guardian SET primary_contact=FALSE, revision=revision+1 WHERE athlete_id=? AND id<>? AND primary_contact=TRUE")) {
            query.setObject(1, member);
            query.setObject(2, guardian);
            query.executeUpdate();
        }
        return guardian;
    }

    private JsonNode response(LocalMembers.Member member) throws Exception {
        var json = JSON.readValue(member.profileData(), com.fasterxml.jackson.databind.node.ObjectNode.class);
        long unpaid;
        try (var connection = database.connect(); var query = connection.prepareStatement("SELECT COUNT(*) FROM payments WHERE athlete_id=? AND paid=FALSE")) {
            query.setObject(1, member.id());
            try (var rows = query.executeQuery()) { rows.next(); unpaid = rows.getLong(1); }
        }
        if (member.photoFileId() != null) json.put("photoFileId", member.photoFileId().toString());
        int age = Period.between(LocalDate.parse(member.birthDate()), LocalDate.now()).getYears();
        return json.put("id", member.id().toString()).put("clubId", club.toString()).put("revision", member.revision()).put("firstName", member.firstName())
            .put("middleName", member.middleName()).put("lastName", member.lastName()).put("dateOfBirth", member.birthDate())
            .put("programGroup", member.group().name()).put("isActive", member.status() == AthleteStatus.ACTIVE)
            .put("clubJoinDate", member.joinedDate()).put("personalId", member.personalId()).put("createdAt", member.createdAt())
            .put("updatedAt", member.updatedAt()).put("age", age).put("isMinor", age < 18).put("totalPaymentsUnpaid", unpaid);
    }

    private static String text(JsonNode input, String field, int max) {
        String value = input.path(field).asText("").strip();
        if (value.length() > max) throw new IllegalArgumentException("Member field is too long");
        return value.isEmpty() ? null : value;
    }
}
