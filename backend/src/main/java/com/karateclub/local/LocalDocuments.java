package com.karateclub.local;

import com.fasterxml.jackson.databind.JsonNode;
import com.karateclub.local.model.DocumentType;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.LinkOption;
import java.nio.file.StandardOpenOption;
import java.sql.ResultSet;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

final class LocalDocuments {
    private static final long MAX_SIZE = 2L * 1024 * 1024 * 1024;
    private final LocalDatabase database;
    private final LocalFiles files;
    private final UUID club;
    LocalDocuments(LocalDatabase database, LocalFiles files, UUID club) {
        this.database = database; this.files = files; this.club = club;
    }
    record Document(UUID id, UUID athleteId, UUID tournamentId, UUID campId, long revision, String title, String documentType, String category, String fileName,
                    long fileSize, String expiresAt, String note, boolean isExpired, boolean isExpiringSoon,
                    String uploadedAt, String downloadUrl) {}

    List<Document> list(UUID member) throws Exception {
        return list(member, null);
    }
    List<Document> list(UUID member, UUID tournament) throws Exception {
        return list(member, tournament, null);
    }
    List<Document> list(UUID member, UUID tournament, UUID camp) throws Exception {
        if (tournament != null && camp != null) throw new IllegalArgumentException("Choose one document event");
        if (member != null) new LocalMembers(database, club).get(member);
        if (tournament != null) new LocalTournaments(database, club).execute("get", new com.fasterxml.jackson.databind.ObjectMapper().createObjectNode().put("id", tournament.toString()));
        if (camp != null) new LocalCamps(database, club, null).execute("detail", new com.fasterxml.jackson.databind.ObjectMapper().createObjectNode().put("id", camp.toString()));
        var result = new ArrayList<Document>();
        try (var connection = database.connect(); var query = connection.prepareStatement(
                "SELECT * FROM documents WHERE archived=FALSE " + (member == null ? "" : "AND athlete_id=? ") + (tournament == null ? "" : "AND tournament_id=? ") + (camp == null ? "" : "AND camp_id=? ") + "ORDER BY uploaded_at DESC,id")) {
            if (member != null) query.setObject(1, member);
            if (tournament != null) query.setObject(member == null ? 1 : 2, tournament);
            if (camp != null) query.setObject(member == null ? 1 : 2, camp);
            try (var rows = query.executeQuery()) { while (rows.next()) result.add(map(rows)); }
        }
        return result;
    }

    Document upload(UUID member, JsonNode input) throws Exception {
        if (member != null) new LocalMembers(database, club).get(member);
        UUID tournament = input.hasNonNull("tournamentId") ? UUID.fromString(input.path("tournamentId").asText()) : null;
        UUID camp = input.hasNonNull("campId") ? UUID.fromString(input.path("campId").asText()) : null;
        if (tournament != null || camp != null) {
            list(null, tournament, camp);
            if (member != null) {
                try (var connection = database.connect(); var query = connection.prepareStatement(tournament != null ? "SELECT 1 FROM tournament_entry WHERE tournament_id=? AND athlete_id=?" : "SELECT 1 FROM camp_participant WHERE camp_id=? AND athlete_id=?")) {
                    query.setObject(1, tournament != null ? tournament : camp); query.setObject(2, member);
                    try (var rows = query.executeQuery()) { if (!rows.next()) throw new IllegalStateException("Document member is not a participant"); }
                }
            }
        }
        String title = input.path("title").asText().strip();
        String note = input.path("note").asText("");
        var type = DocumentType.valueOf(input.path("type").asText());
        String category = input.path("category").asText("");
        if (category.isBlank()) category = type.name();
        if (!category.equals(type.name()) && !category.equals("CLUB_LEGAL")) throw new IllegalArgumentException("Invalid document category");
        if (member != null && category.equals("CLUB_LEGAL")) throw new IllegalArgumentException("A legal document belongs to the club");
        if ((tournament != null || camp != null) && category.equals("CLUB_LEGAL")) throw new IllegalArgumentException("An event document cannot be a club legal document");
        String expiry = input.path("expiresAt").asText("");
        LocalDate expires = expiry.isBlank() ? null : LocalDate.parse(expiry);
        if (title.isEmpty() || title.length() > 240 || note.length() > 12000) throw new IllegalArgumentException("Invalid document details");
        Path source = Path.of(input.path("file").asText());
        if (!source.isAbsolute() || !Files.isRegularFile(source, LinkOption.NOFOLLOW_LINKS)) throw new IOException("Choose a document file");
        String name = source.getFileName().toString();
        long size = Files.size(source);
        if (size > MAX_SIZE || name.length() > 255) throw new IOException("Document is too large");
        UUID object;
        try (var stream = Files.newInputStream(source, LinkOption.NOFOLLOW_LINKS)) {
            var bounded = new java.io.FilterInputStream(stream) {
                long count;
                @Override public int read(byte[] bytes, int offset, int length) throws IOException {
                    int read = super.read(bytes, offset, length);
                    if (read > 0) { count += read; if (count > MAX_SIZE) throw new IOException("Document is too large"); }
                    return read;
                }
            };
            object = files.write(bounded);
            size = bounded.count;
        }
        UUID id = UUID.randomUUID();
        try (var connection = database.connect(); var query = connection.prepareStatement(
                "INSERT INTO documents(id,athlete_id,object_id,title,document_type,file_name,file_size,expires_at,note,category,tournament_id,camp_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")) {
            query.setObject(1, id); query.setObject(2, member); query.setObject(3, object);
            query.setString(4, title); query.setString(5, type.name()); query.setString(6, name);
            query.setLong(7, size); query.setObject(8, expires); query.setString(9, note);
            query.setString(10, category);
            query.setObject(11, tournament);
            query.setObject(12, camp);
            query.executeUpdate();
        } catch (Exception failure) { files.deleteSuperseded(object); throw failure; }
        return list(member).stream().filter(item -> item.id().equals(id)).findFirst().orElseThrow();
    }

    void archive(UUID document, long revision) throws Exception {
        try (var connection = database.connect(); var query = connection.prepareStatement(
                "UPDATE documents SET archived=TRUE, revision=revision+1 WHERE id=? AND revision=? AND archived=FALSE "
                + "AND (athlete_id IS NULL OR athlete_id IN (SELECT id FROM athletes WHERE club_id=?))")) {
            query.setObject(1, document); query.setLong(2, revision); query.setObject(3, club);
            if (query.executeUpdate() != 1) throw new IllegalStateException("Document was changed or archived");
        }
    }

    void download(UUID document, Path destination) throws Exception {
        UUID object;
        try (var connection = database.connect(); var query = connection.prepareStatement(
                "SELECT d.object_id FROM documents d LEFT JOIN athletes a ON a.id=d.athlete_id WHERE d.id=? AND d.archived=FALSE AND (d.athlete_id IS NULL OR a.club_id=?)")) {
            query.setObject(1, document); query.setObject(2, club);
            try (var rows = query.executeQuery()) {
                if (!rows.next()) throw new IllegalStateException("Document is unavailable");
                object = rows.getObject(1, UUID.class);
            }
        }
        if (!destination.isAbsolute() || Files.exists(destination, LinkOption.NOFOLLOW_LINKS)) throw new IOException("Choose a new destination file");
        Path temporary = Files.createTempFile(destination.getParent(), ".download-", ".partial");
        try {
            try (var source = files.open(object); OutputStream target = Files.newOutputStream(temporary, StandardOpenOption.TRUNCATE_EXISTING)) {
                source.transferTo(target);
            }
            Files.move(temporary, destination);
        } finally { Files.deleteIfExists(temporary); }
    }

    private static Document map(ResultSet row) throws Exception {
        LocalDate expiry = row.getObject("expires_at", LocalDate.class);
        boolean expired = expiry != null && expiry.isBefore(LocalDate.now());
        return new Document(row.getObject("id", UUID.class), row.getObject("athlete_id", UUID.class), row.getObject("tournament_id", UUID.class), row.getObject("camp_id", UUID.class), row.getLong("revision"),
            row.getString("title"), row.getString("document_type"), row.getString("category"), row.getString("file_name"), row.getLong("file_size"),
            expiry == null ? null : expiry.toString(), row.getString("note"), expired,
            expiry != null && !expired && !expiry.isAfter(LocalDate.now().plusDays(30)), row.getObject("uploaded_at", OffsetDateTime.class).toString(), "");
    }
}
