package com.karateclub.local;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.file.*;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.Comparator;
import java.util.UUID;

/** Encrypted redo journal makes the database hash and portable vault recoverable together. */
final class LocalPasswords {
    private static final String PENDING = "password-change";
    private static final ObjectMapper JSON = new ObjectMapper();
    static final class AccessFailure extends SecurityException {
        final String code;
        AccessFailure(String code) { super(code); this.code = code; }
    }
    private LocalPasswords() {}
    static void validate(String password) {
        if (password == null || password.length() < 12 || password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72)
            throw new AccessFailure("INVALID_NEW_PASSWORD");
    }
    static LocalKeyVault.Keys unlock(Path directory, String password) throws Exception {
        try { return LocalKeyVault.unlock(directory.resolve("keys.vault"), password.toCharArray()); }
        catch (GeneralSecurityException failure) {
            Path pendingVault = directory.resolve(PENDING).resolve("keys.vault");
            if (Files.isRegularFile(pendingVault, LinkOption.NOFOLLOW_LINKS)) {
                try { return LocalKeyVault.unlock(pendingVault, password.toCharArray()); }
                catch (GeneralSecurityException invalid) { /* Return a credential error without revealing key material. */ }
            }
            throw new AccessFailure("INVALID_CREDENTIALS");
        }
    }
    static UUID owner(LocalDatabase database) throws Exception {
        try (var connection = database.connect(); var query = connection.createStatement(); var rows = query.executeQuery(
                "SELECT DISTINCT u.id FROM local_user u JOIN coach_profile p ON p.user_id=u.id WHERE u.active=TRUE AND u.role='ADMIN'")) {
            if (!rows.next()) throw new IOException("No active local owner");
            UUID id = rows.getObject(1, UUID.class);
            if (rows.next()) throw new IOException("Ambiguous local owner");
            return id;
        }
    }
    static void change(Path directory, LocalDatabase database, LocalKeyVault.Keys keys, UUID user,
                       String password, String currentPassword, String recoveryKey) throws Exception {
        validate(password);
        finish(directory, database, keys);
        Path backups = directory.getParent().resolve("before-password-changes");
        try { Files.createDirectories(backups); LocalArchive.save(directory, database, keys.documentKey(), backups.resolve("Dojo-before-password-" + UUID.randomUUID() + ".kclocal")); }
        catch (Exception failure) { throw new AccessFailure("PASSWORD_BACKUP_FAILED"); }
        prepare(directory, keys, user, password, currentPassword, recoveryKey);
        finish(directory, database, keys);
    }
    // Package-private boundary permits interruption tests before either durable mutation.
    static void prepare(Path directory, LocalKeyVault.Keys keys, UUID user, String password,
                        String currentPassword, String recoveryKey) throws Exception {
        validate(password);
        Path pending = directory.resolve(PENDING);
        if (Files.exists(pending, LinkOption.NOFOLLOW_LINKS)) throw new IOException("Complete the pending password change first");
        Path work = Files.createTempDirectory(directory, ".password-change-");
        try {
            Path vault = Files.copy(directory.resolve("keys.vault"), work.resolve("keys.vault"));
            if (recoveryKey != null) LocalKeyVault.resetPassword(vault, recoveryKey, password.toCharArray());
            else LocalKeyVault.changePassword(vault, currentPassword.toCharArray(), password.toCharArray());
            var verified = LocalKeyVault.unlock(vault, password.toCharArray());
            if (!keys.databasePassword().equals(verified.databasePassword()) || !keys.databaseFileKey().equals(verified.databaseFileKey())
                    || !MessageDigest.isEqual(keys.documentKey(), verified.documentKey())) throw new IOException("Password change key mismatch");
            var record = JSON.createObjectNode().put("user", user.toString())
                .put("hash", new BCryptPasswordEncoder(12).encode(password)).put("vault", digest(vault));
            UUID id = new LocalFiles(work, keys.documentKey()).write(new ByteArrayInputStream(JSON.writeValueAsBytes(record)));
            Files.writeString(work.resolve("record.ref"), id.toString(), StandardOpenOption.CREATE_NEW);
            for (Path durable : java.util.List.of(vault, work.resolve(id.toString()), work.resolve("record.ref"))) {
                try (var channel = java.nio.channels.FileChannel.open(durable, StandardOpenOption.WRITE)) { channel.force(true); }
            }
            Files.move(work, pending, StandardCopyOption.ATOMIC_MOVE);
        } finally { if (Files.exists(work, LinkOption.NOFOLLOW_LINKS)) clean(work); }
    }
    static void finish(Path directory, LocalDatabase database, LocalKeyVault.Keys keys) throws Exception {
        Path pending = directory.resolve(PENDING);
        if (!Files.exists(pending, LinkOption.NOFOLLOW_LINKS)) return;
        if (!Files.isDirectory(pending, LinkOption.NOFOLLOW_LINKS)) throw new IOException("Invalid password journal");
        Path reference = pending.resolve("record.ref");
        if (!Files.isRegularFile(reference, LinkOption.NOFOLLOW_LINKS) || Files.size(reference) != 36) throw new IOException("Invalid password journal reference");
        UUID id = UUID.fromString(Files.readString(reference));
        com.fasterxml.jackson.databind.JsonNode record;
        try (var input = new LocalFiles(pending, keys.documentKey()).open(id)) {
            byte[] data = input.readNBytes(4097);
            if (data.length > 4096) throw new IOException("Invalid password journal size");
            record = JSON.readTree(data);
        }
        Path prepared = pending.resolve("keys.vault"), active = directory.resolve("keys.vault");
        boolean promote = Files.exists(prepared, LinkOption.NOFOLLOW_LINKS);
        if (!record.path("vault").asText().equals(digest(promote ? prepared : active))) throw new IOException("Password journal vault mismatch");
        String hash = record.path("hash").asText();
        if (!hash.matches("\\$2[aby]\\$12\\$[./A-Za-z0-9]{53}")) throw new IOException("Invalid password hash");
        try (var connection = database.connect(); var update = connection.prepareStatement(
                "UPDATE local_user SET password_hash=? WHERE id=? AND active=TRUE AND role='ADMIN'")) {
            update.setString(1, hash); update.setObject(2, UUID.fromString(record.path("user").asText()));
            if (update.executeUpdate() != 1) throw new IOException("Password owner is unavailable");
        }
        if (promote) Files.move(prepared, active, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        clean(pending);
    }
    private static String digest(Path file) throws Exception {
        if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS) || Files.size(file) != LocalKeyVault.ENVELOPE_SIZE) throw new IOException("Invalid password vault");
        return Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(file)));
    }
    private static void clean(Path root) throws IOException {
        try (var entries = Files.walk(root)) { for (Path file : entries.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(file); }
    }
}
