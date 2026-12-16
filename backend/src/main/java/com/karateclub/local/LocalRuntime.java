package com.karateclub.local;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.UUID;

/** Local process boundary: locked on every start, with no listener or network identity service. */
public final class LocalRuntime {
    private final Path directory;
    private LocalDatabase database;
    private UUID user;
    private byte[] documentKey;
    public LocalRuntime(Path directory) { this.directory = directory.toAbsolutePath().normalize(); }
    public synchronized Map<String, Object> status() {
        return Map.of("initialized", Files.exists(directory.resolve("keys.vault")), "unlocked", user != null);
    }
    public synchronized Map<String, Object> onboard(String club, String owner, String username, String password) throws Exception {
        if (Files.exists(directory)) throw new IllegalStateException("Local data already exists; use login or recovery");
        Files.createDirectories(directory.getParent());
        Path staging = Files.createTempDirectory(directory.getParent(), ".local-setup-");
        // Staging is retained on failure for diagnosis; existing data is never overwritten.
        var created = LocalKeyVault.create(staging.resolve("keys.vault"), password.toCharArray());
        var db = new LocalDatabase(staging.resolve("db"), created.keys().databasePassword(), created.keys().databaseFileKey());
        new LocalWorkspace(db).create(club, owner, username, password);
        LocalRecoveryExport.save(staging, created.keys().documentKey(), created.recoveryKey(), false);
        Files.move(staging, directory);
        login(username, password);
        return Map.of("workspace", workspace(), "recoveryKey", created.recoveryKey());
    }
    public synchronized Map<String, Object> login(String username, String password) throws Exception {
        lock();
        var keys = LocalPasswords.unlock(directory, password);
        var candidate = openDatabase(keys);
        var identity = new LocalWorkspace(candidate).authenticate(username, password);
        if (identity.isEmpty()) throw new LocalPasswords.AccessFailure("INVALID_CREDENTIALS");
        database = candidate; user = identity.get(); documentKey = keys.documentKey();
        try { return workspace(); }
        catch (Exception failure) { lock(); throw failure; }
    }
    private LocalDatabase openDatabase(LocalKeyVault.Keys keys) throws Exception {
        var candidate = new LocalDatabase(directory.resolve("db"), keys.databasePassword(), keys.databaseFileKey(), previous -> {
            LocalPasswords.finish(directory, previous, keys);
            Path backups = directory.getParent().resolve("before-migrations"); Files.createDirectories(backups);
            LocalArchive.save(directory, previous, keys.documentKey(), backups.resolve("Dojo-before-migration-" + UUID.randomUUID() + ".kclocal"));
        });
        LocalPasswords.finish(directory, candidate, keys);
        return candidate;
    }
    public synchronized Map<String, String> changePassword(String currentPassword, String password) throws Exception {
        String username = (String) workspace().get("username"); LocalPasswords.validate(password);
        var keys = LocalPasswords.unlock(directory, currentPassword);
        if (!new LocalWorkspace(database).authenticate(username, currentPassword).filter(user::equals).isPresent())
            throw new LocalPasswords.AccessFailure("INVALID_CREDENTIALS");
        boolean changed = false;
        try { LocalPasswords.change(directory, database, keys, user, password, currentPassword, null); changed = true; }
        finally { if (changed || Files.exists(directory.resolve("password-change"))) lock(); }
        return Map.of("username", username);
    }
    public synchronized Map<String, String> resetPassword(String recoveryKey, String password) throws Exception {
        lock(); LocalPasswords.validate(password);
        LocalKeyVault.Keys keys;
        try { keys = LocalKeyVault.recover(directory.resolve("keys.vault"), recoveryKey); }
        catch (java.security.GeneralSecurityException failure) { throw new LocalPasswords.AccessFailure("INVALID_RECOVERY_KEY"); }
        var candidate = openDatabase(keys); UUID owner = LocalPasswords.owner(candidate);
        LocalPasswords.change(directory, candidate, keys, owner, password, null, recoveryKey);
        try (var connection = candidate.connect(); var query = connection.prepareStatement("SELECT username FROM local_user WHERE id=?")) {
            query.setObject(1, owner); try (var rows = query.executeQuery()) { rows.next(); return Map.of("username", rows.getString(1)); }
        }
    }
    public synchronized Map<String, Object> workspace() throws Exception {
        if (user == null) throw new SecurityException("Unlock the application first");
        try (var connection = database.connect(); var query = connection.prepareStatement(
                "SELECT u.id,u.username,u.display_name,u.role,c.id club_id,c.name,p.id coach_id "
                + "FROM local_user u JOIN coach_profile p ON p.user_id=u.id JOIN club c ON c.id=p.club_id WHERE u.id=? AND u.active=TRUE")) {
            query.setObject(1, user);
            try (var rows = query.executeQuery()) {
                if (!rows.next()) { lock(); throw new SecurityException("Local profile is inactive"); }
                return Map.of("userId", rows.getObject("id").toString(), "username", rows.getString("username"),
                    "displayName", rows.getString("display_name"), "role", rows.getString("role"),
                    "clubId", rows.getObject("club_id").toString(), "coachId", rows.getObject("coach_id").toString(),
                    "workspaceName", rows.getString("name"), "recoveryKeyPending", LocalRecoveryExport.pending(directory));
            }
        }
    }
    public synchronized void backup(Path file) throws Exception {
        if (!"ADMIN".equals(workspace().get("role"))) throw new SecurityException("Administrator required");
        LocalArchive.save(directory, database, documentKey, file);
    }
    public synchronized void restore(Path file, String recoveryKey) throws Exception {
        LocalArchive.restore(file, recoveryKey, directory);
    }
    synchronized String recoveryKey() throws Exception {
        if (!"ADMIN".equals(workspace().get("role"))) throw new SecurityException("Administrator required");
        return LocalRecoveryExport.read(directory, documentKey);
    }
    synchronized void recoveryKeySaved() throws Exception {
        recoveryKey();
        LocalRecoveryExport.markSaved(directory);
    }
    synchronized LocalMembers.Page listMembers(String search, int page) throws Exception {
        return members().list(search, page);
    }
    synchronized UUID saveMember(UUID id, long revision, LocalMembers.Input input) throws Exception {
        var members = members();
        if (id == null) return members.create(input);
        members.update(id, revision, input);
        return id;
    }
    private LocalMembers members() throws Exception {
        UUID clubId = UUID.fromString((String) workspace().get("clubId"));
        return new LocalMembers(database, clubId);
    }
    synchronized Object memberProfile(String operation, com.fasterxml.jackson.databind.JsonNode input) throws Exception {
        var profiles = new LocalMemberProfiles(database, UUID.fromString((String) workspace().get("clubId")));
        UUID id = input.hasNonNull("id") ? UUID.fromString(input.path("id").asText()) : null;
        return switch (operation) {
            case "list" -> profiles.list(input.path("page").asInt());
            case "get" -> profiles.get(id);
            case "save" -> profiles.save(id, input);
            case "guardians" -> profiles.guardians(id);
            case "save-guardian" -> profiles.saveGuardian(id, input.hasNonNull("guardianId") ? UUID.fromString(input.path("guardianId").asText()) : null, input);
            default -> throw new IllegalArgumentException("Unknown member operation");
        };
    }
    synchronized byte[] memberPhoto(UUID member) throws Exception {
        return photos().read(member);
    }
    synchronized Object training(String operation, com.fasterxml.jackson.databind.JsonNode input) throws Exception {
        var training = new LocalTraining(database, UUID.fromString((String) workspace().get("clubId")), user);
        return training.execute(operation, input);
    }
    synchronized Object exams(String operation, com.fasterxml.jackson.databind.JsonNode input) throws Exception {
        var current = workspace();
        if (!java.util.List.of("list", "detail").contains(operation) && !"ADMIN".equals(current.get("role"))) throw new SecurityException("Administrator required");
        return new LocalExams(database, UUID.fromString((String) current.get("clubId")), user).execute(operation, input);
    }
    synchronized Object camps(String operation, com.fasterxml.jackson.databind.JsonNode input) throws Exception {
        var current = workspace();
        if (!java.util.List.of("list", "detail", "travel").contains(operation) && !"ADMIN".equals(current.get("role"))) throw new SecurityException("Administrator required");
        return new LocalCamps(database, UUID.fromString((String) current.get("clubId")), user).execute(operation, input);
    }
    synchronized Object tournaments(String operation, com.fasterxml.jackson.databind.JsonNode input) throws Exception {
        UUID club = UUID.fromString((String) workspace().get("clubId"));
        if (java.util.List.of("photos", "photo-upload", "photo-content", "photo-thumbnail").contains(operation)) {
            return new LocalTournamentPhotos(database, new LocalFiles(directory.resolve("objects"), documentKey), club).execute(operation, input);
        }
        return new LocalTournaments(database, club).execute(operation, input);
    }
    synchronized Object documents(String operation, com.fasterxml.jackson.databind.JsonNode input) throws Exception {
        var current = workspace();
        if (!"ADMIN".equals(current.get("role"))) throw new SecurityException("Administrator required");
        UUID club = UUID.fromString((String) current.get("clubId"));
        var documents = new LocalDocuments(database, new LocalFiles(directory.resolve("objects"), documentKey), club);
        UUID member = input.hasNonNull("member") && !input.path("member").asText().isBlank() ? UUID.fromString(input.path("member").asText()) : null;
        return switch (operation) {
            case "list" -> documents.list(member, input.hasNonNull("tournamentId") ? UUID.fromString(input.path("tournamentId").asText()) : null, input.hasNonNull("campId") ? UUID.fromString(input.path("campId").asText()) : null);
            case "upload" -> documents.upload(member, input);
            case "archive" -> { documents.archive(UUID.fromString(input.path("id").asText()), input.path("revision").asLong(-1)); yield java.util.Map.of("archived", true); }
            case "download" -> { documents.download(UUID.fromString(input.path("id").asText()), Path.of(input.path("destination").asText())); yield java.util.Map.of("downloaded", true); }
            default -> throw new IllegalArgumentException("Unknown document operation");
        };
    }
    synchronized Object payments(String operation, com.fasterxml.jackson.databind.JsonNode input) throws Exception {
        var payments = new LocalPayments(database, UUID.fromString((String) workspace().get("clubId")), user);
        return switch (operation) {
            case "month" -> payments.month(input.path("month").asText());
            case "history" -> payments.history(UUID.fromString(input.path("member").asText()));
            case "generate" -> payments.generate(input.path("month").asText());
            case "mark" -> {
                if (!input.path("paid").isBoolean()) throw new IllegalArgumentException("Payment state is required");
                yield payments.mark(UUID.fromString(input.path("member").asText()), input.path("month").asText(), input.path("paid").asBoolean());
            }
            default -> throw new IllegalArgumentException("Unknown payment operation");
        };
    }
    synchronized UUID saveMemberPhoto(UUID member, Path selectedFile) throws Exception {
        return photos().replace(member, selectedFile);
    }
    private LocalMemberPhotos photos() throws Exception {
        UUID club = UUID.fromString((String) workspace().get("clubId"));
        return new LocalMemberPhotos(database, new LocalFiles(directory.resolve("objects"), documentKey), club);
    }
    public synchronized void lock() {
        user = null; database = null;
        if (documentKey != null) java.util.Arrays.fill(documentKey, (byte) 0);
        documentKey = null;
    }
}
