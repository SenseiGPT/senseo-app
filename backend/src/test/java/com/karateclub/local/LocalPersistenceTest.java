package com.karateclub.local;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.Path;
import java.nio.file.Files;
import java.io.ByteArrayInputStream;
import java.sql.SQLException;
import static org.junit.jupiter.api.Assertions.*;

class LocalPersistenceTest {
    @TempDir Path directory;
    private static final String DATABASE_KEY = "generated-test-database-password-123456";
    private static final String FILE_KEY = "independent-test-file-key-1234567890123456789012345";
    private static final String PASSWORD = "a strong local password";

    @Test void ownerSurvivesReopeningWithoutTenantOrExternalServices() throws Exception {
        var database = new LocalDatabase(directory.resolve("db"), DATABASE_KEY, FILE_KEY);
        var identity = new LocalWorkspace(database).create("Local Dojo", "Sensei Owner", "Sensei", PASSWORD);
        var reopened = new LocalDatabase(directory.resolve("db"), DATABASE_KEY, FILE_KEY);
        var workspace = new LocalWorkspace(reopened);
        assertEquals(identity.userId(), workspace.authenticate("SENSEI", PASSWORD).orElseThrow());
        assertTrue(workspace.authenticate("sensei", "incorrect password").isEmpty());
        try (var connection = reopened.connect(); var query = connection.createStatement()) {
            try (var rows = query.executeQuery("SELECT COUNT(*) FROM information_schema.columns WHERE LOWER(column_name) LIKE '%tenant%'")) {
                rows.next(); assertEquals(0, rows.getInt(1));
            }
            try (var rows = query.executeQuery("SELECT password_hash FROM local_user")) {
                rows.next(); assertNotEquals(PASSWORD, rows.getString(1));
            }
            try (var rows = query.executeQuery("SELECT user_id,club_id FROM coach_profile")) {
                rows.next(); assertEquals(identity.userId(), rows.getObject(1)); assertEquals(identity.clubId(), rows.getObject(2));
            }
        }
    }

    @Test void repeatedSetupCannotReplaceTheOriginalOwner() throws Exception {
        var database = new LocalDatabase(directory.resolve("db"), DATABASE_KEY, FILE_KEY);
        var workspace = new LocalWorkspace(database);
        var owner = workspace.create("Original Dojo", "Original Owner", "sensei", PASSWORD);
        assertThrows(SQLException.class, () -> workspace.create("Other Dojo", "Other Owner", "other", PASSWORD));
        assertEquals(owner.userId(), workspace.authenticate("sensei", PASSWORD).orElseThrow());
        assertTrue(workspace.authenticate("other", PASSWORD).isEmpty());
    }

    @Test void invalidSetupLeavesDatabaseAvailableForRetry() throws Exception {
        var workspace = new LocalWorkspace(new LocalDatabase(directory.resolve("db"), DATABASE_KEY, FILE_KEY));
        assertThrows(IllegalArgumentException.class, () -> workspace.create("Dojo", "Owner", "sensei", "short"));
        assertThrows(IllegalArgumentException.class, () -> workspace.create("Dojo", "Owner", "sensei", "я".repeat(40)));
        assertNotNull(workspace.create("Dojo", "Owner", "sensei", PASSWORD).userId());
    }

    @Test void concurrentSetupCreatesExactlyOneOwner() throws Exception {
        var database = new LocalDatabase(directory.resolve("db"), DATABASE_KEY, FILE_KEY);
        var workspace = new LocalWorkspace(database);
        var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            java.util.concurrent.Callable<Boolean> create = () -> {
                try { workspace.create("Dojo", "Owner", "sensei", PASSWORD); return true; }
                catch (SQLException duplicate) {
                    if (!"23505".equals(duplicate.getSQLState())) throw duplicate;
                    return false;
                }
            };
            var results = pool.invokeAll(java.util.List.of(create, create));
            int successful = 0;
            for (var result : results) if (result.get()) successful++;
            assertEquals(1, successful);
            try (var connection = database.connect(); var query = connection.createStatement();
                    var rows = query.executeQuery("SELECT COUNT(*) FROM local_user")) {
                rows.next(); assertEquals(1, rows.getInt(1));
            }
        } finally { pool.shutdownNow(); }
    }

    @Test void disabledOwnerCannotAuthenticate() throws Exception {
        var database = new LocalDatabase(directory.resolve("db"), DATABASE_KEY, FILE_KEY);
        var workspace = new LocalWorkspace(database);
        workspace.create("Dojo", "Owner", "sensei", PASSWORD);
        try (var connection = database.connect(); var query = connection.createStatement()) {
            query.executeUpdate("UPDATE local_user SET active=FALSE");
        }
        assertTrue(workspace.authenticate("sensei", PASSWORD).isEmpty());
    }

    @Test void databaseFileRequiresItsIndependentEncryptionKey() throws Exception {
        Path root = directory.resolve("db");
        var database = new LocalDatabase(root, DATABASE_KEY, FILE_KEY);
        new LocalWorkspace(database).create("Private Dojo", "Sensitive Owner Name", "sensei", PASSWORD);
        assertThrows(RuntimeException.class, () -> new LocalDatabase(root, DATABASE_KEY,
            "a-different-file-key-123456789012345678901234567890"));
        try (var connection = java.sql.DriverManager.getConnection(
                "jdbc:h2:file:" + root.resolve("club").toAbsolutePath().toString().replace('\\', '/')
                    + ";CIPHER=AES;DATABASE_TO_LOWER=TRUE", "club", FILE_KEY + " " + DATABASE_KEY)) {
            try (var statement = connection.createStatement(); var rows = statement.executeQuery("SELECT COUNT(*) FROM local_user")) {
                rows.next(); assertEquals(1, rows.getInt(1));
            }
        }
        byte[] file = Files.readAllBytes(root.resolve("club.mv.db"));
        assertFalse(new String(file, java.nio.charset.StandardCharsets.ISO_8859_1).contains("Sensitive Owner Name"));
        assertThrows(IllegalArgumentException.class, () -> new LocalDatabase(root, FILE_KEY, FILE_KEY));
    }

    @Test void objectsSurviveReopeningAndFailedUploadsLeaveNoPartialFiles() throws Exception {
        Path root = directory.resolve("files");
        var files = new LocalFiles(root, new byte[32]);
        byte[] bytes = {0, 1, 2, 42, -1};
        var id = files.write(new ByteArrayInputStream(bytes));
        try (var stream = new LocalFiles(root, new byte[32]).open(id)) { assertArrayEquals(bytes, stream.readAllBytes()); }
        assertThrows(java.io.IOException.class, () -> files.write(new java.io.InputStream() {
            @Override public int read() throws java.io.IOException { throw new java.io.IOException("interrupted upload"); }
        }));
        try (var entries = Files.list(root)) { assertEquals(1, entries.count()); }
    }
}
