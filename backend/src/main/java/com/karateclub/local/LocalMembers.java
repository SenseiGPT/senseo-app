package com.karateclub.local;

import com.karateclub.local.model.AthleteStatus;
import com.karateclub.local.model.ProgramGroup;
import java.sql.PreparedStatement;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

final class LocalMembers {
    private static final int PAGE_SIZE = 25;
    private static final String COLUMNS = "id,first_name,middle_name,last_name,birth_date,program_group,status,revision,joined_date,personal_id,profile_data,created_at,updated_at,photo_file_id";
    private final LocalDatabase database;
    private final UUID clubId;

    LocalMembers(LocalDatabase database, UUID clubId) {
        this.database = database;
        this.clubId = clubId;
    }

    record Member(UUID id, String firstName, String middleName, String lastName, String birthDate,
                  ProgramGroup group, AthleteStatus status, long revision, String joinedDate,
                  String personalId, String profileData, String createdAt, String updatedAt, UUID photoFileId) {}
    record Page(List<Member> items, boolean hasNext) {}
    record Input(String firstName, String middleName, String lastName, LocalDate birthDate,
                 ProgramGroup group, AthleteStatus status) {
        Input {
            firstName = name(firstName, true);
            middleName = name(middleName, false);
            lastName = name(lastName, true);
            if (birthDate == null || birthDate.isAfter(LocalDate.now()) || birthDate.getYear() < 1900
                    || group == null || status == null) throw new IllegalArgumentException("Invalid member details");
        }
        private static String name(String value, boolean required) {
            String result = value == null ? "" : value.strip();
            if (result.length() > 120 || (required && result.isEmpty())) throw new IllegalArgumentException("Invalid member name");
            return result.isEmpty() ? null : result;
        }
    }

    Page list(String search, int page) throws SQLException {
        if (page < 0 || page > 10000 || search.length() > 120) throw new IllegalArgumentException("Invalid member search");
        String fragment = search.strip().toLowerCase(Locale.ROOT);
        String sql = "SELECT " + COLUMNS + " FROM athletes WHERE club_id=? "
            + "AND LOCATE(?,LOWER(CONCAT(first_name,' ',COALESCE(middle_name || ' ',''),last_name))) > 0 "
            + "ORDER BY last_name,first_name,id LIMIT ? OFFSET ?";
        var members = new ArrayList<Member>();
        try (var connection = database.connect(); var query = connection.prepareStatement(sql)) {
            query.setObject(1, clubId);
            query.setString(2, fragment);
            query.setInt(3, PAGE_SIZE + 1);
            query.setInt(4, page * PAGE_SIZE);
            try (var rows = query.executeQuery()) {
                while (rows.next()) members.add(member(rows));
            }
        }
        boolean hasNext = members.size() > PAGE_SIZE;
        if (hasNext) members.remove(PAGE_SIZE);
        return new Page(List.copyOf(members), hasNext);
    }

    UUID create(Input input) throws SQLException {
        try (var connection = database.connect()) { return create(connection, input); }
    }

    UUID create(Connection connection, Input input) throws SQLException {
        UUID id = UUID.randomUUID();
        try (var query = connection.prepareStatement(
                "INSERT INTO athletes(first_name,middle_name,last_name,birth_date,program_group,status,club_id,id,joined_date) VALUES (?,?,?,?,?,?,?,?,?)")) {
            bind(query, input, id);
            query.setObject(9, LocalDate.now());
            query.executeUpdate();
        }
        return id;
    }

    void update(UUID id, long revision, Input input) throws SQLException {
        try (var connection = database.connect()) { update(connection, id, revision, input); }
    }

    void update(Connection connection, UUID id, long revision, Input input) throws SQLException {
        try (var query = connection.prepareStatement(
                "UPDATE athletes SET first_name=?,middle_name=?,last_name=?,birth_date=?,program_group=?,status=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP "
                + "WHERE club_id=? AND id=? AND revision=?")) {
            bind(query, input, id);
            query.setLong(9, revision);
            if (query.executeUpdate() != 1) throw new IllegalStateException("Member was changed or removed");
        }
    }

    Member get(UUID id) throws SQLException {
        try (var connection = database.connect(); var query = connection.prepareStatement(
                "SELECT " + COLUMNS + " FROM athletes WHERE club_id=? AND id=?")) {
            query.setObject(1, clubId);
            query.setObject(2, id);
            try (var rows = query.executeQuery()) {
                if (!rows.next()) throw new IllegalStateException("Member was not found");
                return member(rows);
            }
        }
    }

    private void bind(PreparedStatement query, Input input, UUID id) throws SQLException {
        query.setString(1, input.firstName());
        query.setString(2, input.middleName());
        query.setString(3, input.lastName());
        query.setObject(4, input.birthDate());
        query.setString(5, input.group().name());
        query.setString(6, input.status().name());
        query.setObject(7, clubId);
        query.setObject(8, id);
    }

    private static Member member(ResultSet row) throws SQLException {
        return new Member(row.getObject("id", UUID.class), row.getString("first_name"), row.getString("middle_name"),
            row.getString("last_name"), row.getObject("birth_date", LocalDate.class).toString(),
            ProgramGroup.valueOf(row.getString("program_group")), AthleteStatus.valueOf(row.getString("status")), row.getLong("revision"),
            row.getObject("joined_date", LocalDate.class).toString(), row.getString("personal_id"), row.getString("profile_data"),
            row.getObject("created_at", java.time.OffsetDateTime.class).toString(), row.getObject("updated_at", java.time.OffsetDateTime.class).toString(),
            row.getObject("photo_file_id", UUID.class));
    }
}
