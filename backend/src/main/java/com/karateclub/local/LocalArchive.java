package com.karateclub.local;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.EOFException;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.Comparator;
import java.util.HashSet;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;

/** Bundles encrypted payloads and authenticates the complete archive. */
final class LocalArchive {
    private static final String VAULT = "keys.vault";
    private static final String DATABASE = "database.zip";
    private static final String OBJECTS = "objects/";
    private static final int TAG_LENGTH = 32;
    private LocalArchive() {}

    static void save(Path source, LocalDatabase database, byte[] documentKey, Path output) throws Exception {
        Path target = output.toAbsolutePath().normalize();
        if (target.startsWith(source) || Files.exists(target, LinkOption.NOFOLLOW_LINKS)) {
            throw new IOException("Choose a new backup file outside the installation");
        }
        Path staging = Files.createTempDirectory(source.getParent(), ".backup-");
        try {
            verifyPhotoReferences(database, source.resolve("objects"));
            Path snapshot = staging.resolve(DATABASE);
            database.backup(snapshot);
            Path pending = Files.createTempFile(target.getParent(), ".backup-", ".partial");
            try {
                try (var zip = new ZipOutputStream(Files.newOutputStream(pending))) {
                    add(zip, VAULT, source.resolve(VAULT));
                    add(zip, DATABASE, snapshot);
                    Path objects = source.resolve("objects");
                    if (Files.isDirectory(objects, LinkOption.NOFOLLOW_LINKS)) {
                        try (var entries = Files.list(objects)) {
                            for (Path file : entries.toList()) {
                                String name = file.getFileName().toString();
                                if (isObjectId(name)) add(zip, OBJECTS + name, file);
                            }
                        }
                    }
                }
                Files.write(pending, tag(pending, Files.size(pending), documentKey), StandardOpenOption.APPEND);
                Files.move(pending, target);
            } finally { Files.deleteIfExists(pending); }
        } finally { clean(staging); }
    }

    static void restore(Path input, String recoveryKey, Path target) throws Exception {
        if (Files.exists(target, LinkOption.NOFOLLOW_LINKS)) throw new IOException("Restore requires an empty installation");
        Files.createDirectories(target.getParent());
        Path work = Files.createTempDirectory(target.getParent(), ".restore-");
        try {
            Path workingArchive = Files.copy(input, work.resolve("archive"));
            Path data = Files.createDirectory(work.resolve("data"));
            try (var zip = new ZipFile(workingArchive.toFile())) {
                var vault = zip.getEntry(VAULT);
                if (vault == null || vault.getSize() != LocalKeyVault.ENVELOPE_SIZE) throw new IOException("Unsupported archive");
                try (var stream = zip.getInputStream(vault)) {
                    byte[] bytes = stream.readNBytes(LocalKeyVault.ENVELOPE_SIZE + 1);
                    if (bytes.length != LocalKeyVault.ENVELOPE_SIZE) throw new IOException("Invalid archive key vault");
                    Files.write(data.resolve(VAULT), bytes);
                }
                var keys = LocalKeyVault.recover(data.resolve(VAULT), recoveryKey);
                verify(workingArchive, keys.documentKey());
                extract(zip, data, keys);
                var db = new LocalDatabase(data.resolve("db"), keys.databasePassword(), keys.databaseFileKey());
                verifyPhotoReferences(db, data.resolve("objects"));
                try (var connection = db.connect(); var query = connection.createStatement(); var rows = query.executeQuery(
                        "SELECT COUNT(*) FROM local_installation JOIN club ON 1=1 JOIN coach_profile p ON p.club_id=club.id "
                        + "JOIN local_user u ON u.id=p.user_id WHERE u.active=TRUE AND u.role='ADMIN'")) {
                    if (!rows.next() || rows.getInt(1) < 1) throw new IOException("Archive has no active administrator");
                }
                LocalRecoveryExport.save(data, keys.documentKey(), recoveryKey, true);
            }
            Files.move(data, target);
        } finally { clean(work); }
    }

    private static void extract(ZipFile zip, Path data, LocalKeyVault.Keys keys) throws IOException {
        Path nested = data.resolve(DATABASE);
        var storage = new LocalFiles(data.resolve("objects"), keys.documentKey());
        var seen = new HashSet<String>();
        var entries = zip.entries();
        while (entries.hasMoreElements()) {
            var entry = entries.nextElement();
            String name = entry.getName();
            if (entry.isDirectory() || !seen.add(name)) throw new IOException("Unexpected archive entry");
            if (name.equals(VAULT)) continue;
            if (name.equals(DATABASE)) {
                try (var stream = zip.getInputStream(entry)) { Files.copy(stream, nested); }
            } else if (name.startsWith(OBJECTS) && isObjectId(name.substring(OBJECTS.length()))) {
                try (var stream = zip.getInputStream(entry)) { Files.copy(stream, data.resolve(name)); }
                try (var stream = storage.open(UUID.fromString(name.substring(OBJECTS.length())))) {
                    stream.transferTo(OutputStream.nullOutputStream());
                }
            } else throw new IOException("Unexpected archive entry");
        }
        try (var database = new ZipFile(nested.toFile())) {
            var entry = database.getEntry("club.mv.db");
            if (entry == null || database.size() != 1) throw new IOException("Invalid database snapshot");
            try (var stream = database.getInputStream(entry)) {
                Files.copy(stream, Files.createDirectory(data.resolve("db")).resolve("club.mv.db"));
            }
        }
        Files.delete(nested);
    }

    private static void add(ZipOutputStream zip, String entry, Path file) throws IOException {
        if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)) throw new IOException("Invalid backup source");
        zip.putNextEntry(new ZipEntry(entry));
        Files.copy(file, zip);
        zip.closeEntry();
    }

    private static void verifyPhotoReferences(LocalDatabase database, Path objects) throws Exception {
        var columns = new HashSet<String>();
        try (var connection = database.connect(); var query = connection.createStatement(); var rows = query.executeQuery("SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public'")) {
            while (rows.next()) columns.add(rows.getString(1) + "." + rows.getString(2));
        }
        var selects = new java.util.ArrayList<String>();
        for (String reference : java.util.List.of("athletes.photo_file_id", "documents.object_id", "tournament_photo.object_id", "tournament_photo.thumbnail_id", "legacy_object.object_id")) {
            if (!columns.contains(reference)) continue;
            String[] field = reference.split("\\.");
            selects.add("SELECT " + field[1] + " FROM " + field[0] + " WHERE " + field[1] + " IS NOT NULL");
        }
        if (selects.isEmpty()) return;
        try (var connection = database.connect(); var query = connection.createStatement();
                var rows = query.executeQuery(String.join(" UNION ", selects))) {
            while (rows.next()) {
                UUID id = rows.getObject(1, UUID.class);
                if (!Files.isRegularFile(objects.resolve(id.toString()), LinkOption.NOFOLLOW_LINKS)) {
                    throw new IOException("A member photo is missing from storage");
                }
            }
        }
    }

    private static boolean isObjectId(String name) {
        try { return UUID.fromString(name).toString().equals(name); }
        catch (IllegalArgumentException failure) { return false; }
    }

    private static byte[] tag(Path file, long length, byte[] documentKey) throws IOException, GeneralSecurityException {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(documentKey, "HmacSHA256"));
        mac.update("Karate Club standalone backup v1".getBytes(StandardCharsets.UTF_8));
        try (var stream = Files.newInputStream(file)) {
            byte[] buffer = new byte[65536];
            while (length > 0) {
                int count = stream.read(buffer, 0, (int) Math.min(length, buffer.length));
                if (count < 0) throw new EOFException("Incomplete archive");
                mac.update(buffer, 0, count);
                length -= count;
            }
        }
        return mac.doFinal();
    }

    private static void verify(Path file, byte[] key) throws Exception {
        long length = Files.size(file) - TAG_LENGTH;
        if (length <= 0) throw new IOException("Incomplete archive");
        try (var stream = Files.newInputStream(file)) {
            stream.skipNBytes(length);
            if (!MessageDigest.isEqual(stream.readNBytes(TAG_LENGTH), tag(file, length, key))) {
                throw new IOException("Archive authentication failed");
            }
        }
    }

    private static void clean(Path root) throws IOException {
        try (var files = Files.walk(root)) {
            for (Path file : files.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(file);
        }
    }
}
