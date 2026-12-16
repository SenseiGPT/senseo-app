package com.karateclub.local;

import com.fasterxml.jackson.databind.JsonNode;
import com.karateclub.local.model.ProgramGroup;
import com.karateclub.local.model.AttendanceStatus;
import com.karateclub.local.model.ExerciseCategory;
import java.sql.Connection;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;

final class LocalTraining {
    private final LocalDatabase database;
    private final UUID club;
    private final UUID user;
    LocalTraining(LocalDatabase database, UUID club, UUID user) { this.database = database; this.club = club; this.user = user; }
    record Exercise(UUID id, UUID clubId, String name, String category, String description, String createdAt) {}
    record Session(UUID id, UUID clubId, String title, String eventDate, String startTime, String endTime,
                   String location, String status, int participantCount, String createdAt) {}
    record Item(UUID id, String exerciseName, Integer durationMin, String notes, int sequenceOrder) {}
    record Plan(long revision, String programGroup, String sessionType, List<Item> items) {}
    record Attendance(UUID athleteId, String firstName, String lastName, String attendanceStatus, long revision) {}

    Object execute(String operation, JsonNode input) throws Exception {
        return switch (operation) {
            case "sessions" -> sessions();
            case "generate" -> generate(input);
            case "exercises" -> exercises();
            case "create-exercise" -> createExercise(input);
            case "plan" -> plan(UUID.fromString(input.path("id").asText()));
            case "add-item" -> addItem(input);
            case "roster" -> roster(UUID.fromString(input.path("id").asText()));
            case "record" -> record(input);
            default -> throw new IllegalArgumentException("Unknown training operation");
        };
    }

    private List<Exercise> exercises() throws Exception {
        var result = new ArrayList<Exercise>();
        try (var connection = database.connect(); var query = connection.prepareStatement("SELECT * FROM exercise WHERE club_id=? ORDER BY name,id")) {
            query.setObject(1, club);
            try (var rows = query.executeQuery()) {
                while (rows.next()) result.add(new Exercise(rows.getObject("id", UUID.class), club, rows.getString("name"), rows.getString("category"),
                    rows.getString("description"), rows.getObject("created_at", OffsetDateTime.class).toString()));
            }
        }
        return result;
    }
    private Exercise createExercise(JsonNode input) throws Exception {
        UUID id = UUID.randomUUID();
        String name = text(input, "name", 255);
        if (name.isBlank()) throw new IllegalArgumentException("Exercise name is required");
        var category = ExerciseCategory.valueOf(input.path("category").asText());
        try (var connection = database.connect(); var query = connection.prepareStatement("INSERT INTO exercise(id,club_id,name,category,description) VALUES (?,?,?,?,?)")) {
            query.setObject(1, id); query.setObject(2, club); query.setString(3, name); query.setString(4, category.name());
            query.setString(5, text(input, "description", 12000)); query.executeUpdate();
        }
        return exercises().stream().filter(item -> item.id().equals(id)).findFirst().orElseThrow();
    }
    private List<Session> sessions() throws Exception {
        var result = new ArrayList<Session>();
        try (var connection = database.connect(); var query = connection.prepareStatement("SELECT s.*, (SELECT COUNT(*) FROM training_attendance a WHERE a.session_id=s.id) participants FROM training_session s WHERE club_id=? ORDER BY event_date,start_time,id")) {
            query.setObject(1, club);
            try (var rows = query.executeQuery()) {
                while (rows.next()) result.add(new Session(rows.getObject("id", UUID.class), club,
                    rows.getString("program_group").equals("SMALL_GROUP") ? "Тренировка · Малка група" : "Тренировка · Голяма група",
                    rows.getObject("event_date", LocalDate.class).toString(), rows.getObject("start_time", LocalTime.class).toString(),
                    rows.getObject("end_time", LocalTime.class).toString(), rows.getString("location"), "SCHEDULED", rows.getInt("participants"), rows.getObject("created_at", OffsetDateTime.class).toString()));
            }
        }
        return result;
    }
    private Map<String, Integer> generate(JsonNode input) throws Exception {
        int year = input.path("year").asInt();
        if (year < 2000 || year > 2100) throw new IllegalArgumentException("Invalid training year");
        var month = YearMonth.of(year, input.path("month").asInt());
        var group = ProgramGroup.valueOf(input.path("programGroup").asText());
        var start = LocalTime.parse(input.path("startTime").asText());
        var end = LocalTime.parse(input.path("endTime").asText());
        if (!end.isAfter(start)) throw new IllegalArgumentException("End time must follow start time");
        var days = new HashSet<DayOfWeek>();
        for (var day : input.path("trainingDays")) days.add(DayOfWeek.valueOf(day.asText()));
        if (days.isEmpty()) throw new IllegalArgumentException("Choose training days");
        String location = text(input, "location", 500);
        int created = 0, skipped = 0;
        try (var connection = database.connect()) {
            connection.setAutoCommit(false);
            try {
                for (LocalDate date = month.atDay(1); !date.isAfter(month.atEndOfMonth()); date = date.plusDays(1)) {
                    if (!days.contains(date.getDayOfWeek())) continue;
                    try (var query = connection.prepareStatement("SELECT start_time,end_time FROM training_session WHERE club_id=? AND program_group=? AND event_date=? AND start_time<? AND end_time>?")) {
                        query.setObject(1, club); query.setString(2, group.name()); query.setObject(3, date); query.setObject(4, end); query.setObject(5, start);
                        try (var rows = query.executeQuery()) {
                            if (rows.next()) {
                                if (rows.getObject(1, LocalTime.class).equals(start) && rows.getObject(2, LocalTime.class).equals(end)) { skipped++; continue; }
                                throw new IllegalStateException("Training sessions overlap");
                            }
                        }
                    }
                    UUID id = UUID.randomUUID();
                    try (var query = connection.prepareStatement("INSERT INTO training_session(id,club_id,program_group,event_date,start_time,end_time,location) VALUES (?,?,?,?,?,?,?)")) {
                        query.setObject(1, id); query.setObject(2, club); query.setString(3, group.name()); query.setObject(4, date);
                        query.setObject(5, start); query.setObject(6, end); query.setString(7, location); query.executeUpdate();
                    }
                    try (var query = connection.prepareStatement("INSERT INTO training_attendance(session_id,athlete_id) SELECT ?,id FROM athletes WHERE club_id=? AND program_group=? AND status='ACTIVE'")) {
                        query.setObject(1, id); query.setObject(2, club); query.setString(3, group.name()); query.executeUpdate();
                    }
                    created++;
                }
                connection.commit();
            } catch (Exception failure) { connection.rollback(); throw failure; }
        }
        return Map.of("createdSessions", created, "skippedExistingSessions", skipped);
    }
    private Plan plan(UUID id) throws Exception {
        try (var connection = database.connect()) {
            long revision;
            String group;
            try (var query = connection.prepareStatement("SELECT revision,program_group FROM training_session WHERE id=? AND club_id=?")) {
                query.setObject(1, id); query.setObject(2, club);
                try (var rows = query.executeQuery()) {
                    if (!rows.next()) throw new IllegalStateException("Training session unavailable");
                    revision = rows.getLong(1); group = rows.getString(2);
                }
            }
            var items = new ArrayList<Item>();
            try (var query = connection.prepareStatement("SELECT i.*,e.name FROM training_item i JOIN exercise e ON e.id=i.exercise_id WHERE session_id=? ORDER BY sequence_order")) {
                query.setObject(1, id);
                try (var rows = query.executeQuery()) {
                    while (rows.next()) items.add(new Item(rows.getObject("id", UUID.class), rows.getString("name"), rows.getObject("duration_min", Integer.class), rows.getString("notes"), rows.getInt("sequence_order")));
                }
            }
            return new Plan(revision, group, "REGULAR", items);
        }
    }
    private Plan addItem(JsonNode input) throws Exception {
        UUID session = UUID.fromString(input.path("id").asText()), exercise = UUID.fromString(input.path("exerciseId").asText());
        Integer duration = input.hasNonNull("durationMin") ? input.path("durationMin").asInt() : null;
        if (duration != null && (duration < 1 || duration > 1440)) throw new IllegalArgumentException("Invalid exercise duration");
        String notes = text(input, "notes", 12000);
        try (var connection = database.connect()) {
            connection.setAutoCommit(false);
            try {
                try (var query = connection.prepareStatement("UPDATE training_session SET revision=revision+1 WHERE id=? AND club_id=? AND revision=?")) {
                    query.setObject(1, session); query.setObject(2, club); query.setLong(3, input.path("revision").asLong(-1));
                    if (query.executeUpdate() != 1) throw new IllegalStateException("Training plan was changed");
                }
                try (var query = connection.prepareStatement("INSERT INTO training_item(id,session_id,exercise_id,duration_min,notes,sequence_order) SELECT ?,?,?,?, ?, (SELECT COUNT(*) FROM training_item WHERE session_id=?) WHERE EXISTS(SELECT 1 FROM exercise WHERE id=? AND club_id=?)")) {
                    query.setObject(1, UUID.randomUUID()); query.setObject(2, session); query.setObject(3, exercise); query.setObject(4, duration);
                    query.setString(5, notes); query.setObject(6, session); query.setObject(7, exercise); query.setObject(8, club);
                    if (query.executeUpdate() != 1) throw new IllegalStateException("Exercise unavailable");
                }
                connection.commit();
            } catch (Exception failure) { connection.rollback(); throw failure; }
        }
        return plan(session);
    }
    private List<Attendance> roster(UUID id) throws Exception {
        plan(id);
        var result = new ArrayList<Attendance>();
        try (var connection = database.connect(); var query = connection.prepareStatement("SELECT a.id,a.first_name,a.last_name,r.attendance_status,r.revision FROM training_attendance r JOIN athletes a ON a.id=r.athlete_id WHERE session_id=? ORDER BY a.last_name,a.first_name,a.id")) {
            query.setObject(1, id);
            try (var rows = query.executeQuery()) {
                while (rows.next()) result.add(new Attendance(rows.getObject("id", UUID.class), rows.getString("first_name"), rows.getString("last_name"), rows.getString("attendance_status"), rows.getLong("revision")));
            }
        }
        return result;
    }
    private Attendance record(JsonNode input) throws Exception {
        UUID session = UUID.fromString(input.path("id").asText()), member = UUID.fromString(input.path("athleteId").asText());
        plan(session);
        var status = AttendanceStatus.valueOf(input.path("status").asText());
        if (status == AttendanceStatus.REGISTERED) throw new IllegalArgumentException("Choose an attendance status");
        try (var connection = database.connect(); var query = connection.prepareStatement("UPDATE training_attendance SET attendance_status=?,revision=revision+1,recorded_by_user_id=? WHERE session_id=? AND athlete_id=? AND revision=?")) {
            query.setString(1, status.name()); query.setObject(2, user); query.setObject(3, session); query.setObject(4, member); query.setLong(5, input.path("revision").asLong(-1));
            if (query.executeUpdate() != 1) throw new IllegalStateException("Attendance was changed or the member is outside this roster");
        }
        return roster(session).stream().filter(item -> item.athleteId().equals(member)).findFirst().orElseThrow();
    }
    private static String text(JsonNode input, String field, int maximum) {
        String value = input.path(field).asText("").strip();
        if (value.length() > maximum) throw new IllegalArgumentException("Training field is too long");
        return value;
    }
}
