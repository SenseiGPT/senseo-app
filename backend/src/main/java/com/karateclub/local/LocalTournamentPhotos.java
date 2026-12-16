package com.karateclub.local;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.file.Path;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

final class LocalTournamentPhotos {
    private final LocalDatabase database;
    private final LocalFiles files;
    private final UUID club;
    LocalTournamentPhotos(LocalDatabase database, LocalFiles files, UUID club) {
        this.database = database; this.files = files; this.club = club;
    }
    record Photo(UUID id, String title, String mediaKind, String createdAt) {}
    record Content(byte[] data, String contentType) {}
    Object execute(String operation, JsonNode input) throws Exception {
        if (operation.equals("photo-content") || operation.equals("photo-thumbnail")) return content(UUID.fromString(input.path("photoId").asText()), operation.equals("photo-thumbnail"));
        UUID tournament = UUID.fromString(input.path("id").asText());
        new LocalTournaments(database, club).execute("get", new ObjectMapper().createObjectNode().put("id", tournament.toString()));
        if (operation.equals("photos")) return list(tournament);
        if (!operation.equals("photo-upload")) throw new IllegalArgumentException("Unknown photo operation");
        Path source = Path.of(input.path("file").asText());
        String title = source.getFileName().toString();
        if (title.isBlank() || title.length() > 255) throw new IllegalArgumentException("Invalid photo title");
        byte[] original = LocalMemberPhotos.readSource(source);
        byte[] thumbnail = LocalMemberPhotos.thumbnail(original);
        String contentType = original.length >= 8 && original[0] == (byte) 0x89 && original[1] == 'P' ? "image/png" : "image/jpeg";
        UUID object = files.write(new ByteArrayInputStream(original)), preview = null, id = UUID.randomUUID();
        try {
            preview = files.write(new ByteArrayInputStream(thumbnail));
            try (var connection = database.connect(); var query = connection.prepareStatement("INSERT INTO tournament_photo(id,tournament_id,object_id,thumbnail_id,title,content_type) VALUES (?,?,?,?,?,?)")) {
                query.setObject(1, id); query.setObject(2, tournament); query.setObject(3, object); query.setObject(4, preview); query.setString(5, title); query.setString(6, contentType); query.executeUpdate();
            }
        } catch (Exception failure) { files.deleteSuperseded(object); if (preview != null) files.deleteSuperseded(preview); throw failure; }
        return list(tournament).stream().filter(photo -> photo.id().equals(id)).findFirst().orElseThrow();
    }
    private List<Photo> list(UUID tournament) throws Exception {
        var result = new ArrayList<Photo>();
        try (var connection = database.connect(); var query = connection.prepareStatement("SELECT * FROM tournament_photo WHERE tournament_id=? ORDER BY created_at,id")) {
            query.setObject(1, tournament);
            try (var rows = query.executeQuery()) { while (rows.next()) result.add(new Photo(rows.getObject("id", UUID.class), rows.getString("title"), "PHOTO", rows.getObject("created_at", OffsetDateTime.class).toString())); }
        }
        return result;
    }
    private Content content(UUID photo, boolean thumbnail) throws Exception {
        try (var connection = database.connect(); var query = connection.prepareStatement("SELECT p.* FROM tournament_photo p JOIN tournament t ON t.id=p.tournament_id WHERE p.id=? AND t.club_id=?")) {
            query.setObject(1, photo); query.setObject(2, club);
            try (var rows = query.executeQuery()) {
                if (!rows.next()) throw new IllegalStateException("Photo unavailable");
                try (var source = files.open(rows.getObject(thumbnail ? "thumbnail_id" : "object_id", UUID.class))) {
                    int maximum = thumbnail ? 512 * 1024 : 16 * 1024 * 1024;
                    byte[] data = source.readNBytes(maximum + 1);
                    if (data.length > maximum) throw new IOException("Stored photo exceeds size limit");
                    return new Content(data, thumbnail ? "image/jpeg" : rows.getString("content_type"));
                }
            }
        }
    }
}
