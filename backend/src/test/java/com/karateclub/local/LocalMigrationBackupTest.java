package com.karateclub.local;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.*;
import static org.junit.jupiter.api.Assertions.*;

class LocalMigrationBackupTest {
    @TempDir Path root;
    private LocalKeyVault.Keys previousVersion(Path source) throws Exception {
        var runtime = new LocalRuntime(source);
        runtime.onboard("Dojo", "Sensei", "sensei", "a migration test password"); runtime.lock();
        var keys = LocalKeyVault.unlock(source.resolve("keys.vault"), "a migration test password".toCharArray());
        var database = new LocalDatabase(source.resolve("db"), keys.databasePassword(), keys.databaseFileKey());
        try (var connection = database.connect(); var query = connection.createStatement()) {
            // This isolated fixture represents the already-shipped schema 13.
            query.execute("DROP TABLE legacy_record"); query.execute("DROP TABLE legacy_object"); query.execute("DROP TABLE legacy_import");
            query.executeUpdate("DELETE FROM flyway_schema_history WHERE version='14'");
        }
        return keys;
    }
    @Test void loginBacksUpBeforePendingMigrationAndDoesNotRepeatAfterSuccess() throws Exception {
        Path source = root.resolve("installation"); var keys = previousVersion(source);
        String recoveryKey = LocalRecoveryExport.read(source, keys.documentKey());
        var runtime = new LocalRuntime(source); runtime.login("sensei", "a migration test password"); runtime.lock();
        Path backups = root.resolve("before-migrations");
        Path archive;
        try (var files = Files.list(backups)) { var saved = files.filter(file -> file.toString().endsWith(".kclocal")).toList(); assertEquals(1, saved.size()); archive = saved.get(0); }
        // Inspect the encrypted snapshot without running migrations: it must still be schema 13.
        Path snapshot = root.resolve("snapshot.zip"), inspection = Files.createDirectory(root.resolve("inspection"));
        try (var outer = new java.util.zip.ZipFile(archive.toFile()); var content = outer.getInputStream(outer.getEntry("database.zip"))) { Files.copy(content, snapshot); }
        try (var inner = new java.util.zip.ZipFile(snapshot.toFile()); var content = inner.getInputStream(inner.getEntry("club.mv.db"))) { Files.copy(content, inspection.resolve("club.mv.db")); }
        String inspectedFile = inspection.resolve("club").toAbsolutePath().toString().replace('\\','/');
        try (var connection = java.sql.DriverManager.getConnection("jdbc:h2:file:" + inspectedFile + ";CIPHER=AES;DATABASE_TO_LOWER=TRUE;DB_CLOSE_ON_EXIT=FALSE", "club", keys.databaseFileKey() + " " + keys.databasePassword());
             var query = connection.createStatement(); var rows = query.executeQuery("SELECT COUNT(*) FROM flyway_schema_history WHERE version='14'")) {
            rows.next(); assertEquals(0, rows.getInt(1));
        }
        Path restored = root.resolve("restored"); LocalArchive.restore(archive, recoveryKey, restored);
        var recovered = new LocalRuntime(restored);
        assertEquals("sensei", recovered.login("sensei", "a migration test password").get("username")); recovered.lock();
        runtime.login("sensei", "a migration test password");
        try (var files = Files.list(backups)) { assertEquals(1, files.count()); }
    }
    @Test void failedBackupPreventsSchemaChanges() throws Exception {
        Path source = root.resolve("installation"); var keys = previousVersion(source);
        Files.writeString(root.resolve("before-migrations"), "Not a directory");
        assertThrows(java.io.IOException.class, () -> new LocalRuntime(source).login("sensei", "a migration test password"));
        String file = source.resolve("db/club").toAbsolutePath().toString().replace('\\','/');
        try (var connection = java.sql.DriverManager.getConnection("jdbc:h2:file:" + file + ";CIPHER=AES;DATABASE_TO_LOWER=TRUE;DB_CLOSE_ON_EXIT=FALSE", "club", keys.databaseFileKey() + " " + keys.databasePassword());
             var query = connection.createStatement(); var rows = query.executeQuery("SELECT COUNT(*) FROM flyway_schema_history WHERE version='14'")) {
            rows.next(); assertEquals(0, rows.getInt(1));
        }
    }
}
