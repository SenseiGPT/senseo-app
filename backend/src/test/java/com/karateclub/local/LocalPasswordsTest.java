package com.karateclub.local;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.io.ByteArrayInputStream;
import java.nio.file.*;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.*;

class LocalPasswordsTest {
    @TempDir Path root;
    private static final String ORIGINAL = "original password 123", CHANGED = "changed password 456";
    private Path directory() { return root.resolve("installation"); }
    private LocalRuntime setup() throws Exception {
        var runtime = new LocalRuntime(directory()); runtime.onboard("Dojo", "Sensei", "sensei", ORIGINAL); return runtime;
    }
    private LocalKeyVault.Keys keys() throws Exception { return LocalKeyVault.unlock(directory().resolve("keys.vault"), ORIGINAL.toCharArray()); }
    private LocalDatabase database(LocalKeyVault.Keys keys) throws Exception { return new LocalDatabase(directory().resolve("db"), keys.databasePassword(), keys.databaseFileKey()); }
    @Test void changePreservesIdentityCiphertextAndRecoveryButRejectsOldPassword() throws Exception {
        var runtime = setup(); var identity = runtime.workspace(); var keys = keys();
        UUID file = new LocalFiles(directory().resolve("objects"), keys.documentKey()).write(new ByteArrayInputStream("exact original file".getBytes()));
        byte[] ciphertext = Files.readAllBytes(directory().resolve("objects").resolve(file.toString()));
        String recovery = runtime.recoveryKey();
        assertEquals("sensei", runtime.changePassword(ORIGINAL, CHANGED).get("username"));
        assertEquals(false, runtime.status().get("unlocked"));
        assertThrows(SecurityException.class, () -> runtime.login("sensei", ORIGINAL));
        assertEquals(identity.get("userId"), runtime.login("sensei", CHANGED).get("userId"));
        assertArrayEquals(ciphertext, Files.readAllBytes(directory().resolve("objects").resolve(file.toString())));
        assertEquals(keys.databaseFileKey(), LocalKeyVault.recover(directory().resolve("keys.vault"), recovery).databaseFileKey());
        assertTrue(new LocalWorkspace(database(keys)).authenticate("sensei", CHANGED).isPresent());
        assertFalse(Files.exists(directory().resolve("password-change")));
    }
    @Test void recoveryWorksWhileLockedAndReturnsTheActualUsername() throws Exception {
        var runtime = setup(); String recovery = runtime.recoveryKey(); var id = runtime.workspace().get("userId"); runtime.lock();
        assertEquals("sensei", runtime.resetPassword(recovery, CHANGED).get("username"));
        assertThrows(SecurityException.class, () -> runtime.login("sensei", ORIGINAL));
        assertEquals(id, runtime.login("sensei", CHANGED).get("userId"));
    }
    @Test void wrongCredentialsInvalidPasswordsAndFailedBackupNeverChangeTheVault() throws Exception {
        var runtime = setup(); String recovery = runtime.recoveryKey(); byte[] original = Files.readAllBytes(directory().resolve("keys.vault"));
        assertThrows(SecurityException.class, () -> runtime.changePassword("incorrect password", CHANGED));
        assertEquals(true, runtime.status().get("unlocked"));
        assertThrows(SecurityException.class, () -> runtime.changePassword(ORIGINAL, "short"));
        assertThrows(SecurityException.class, () -> runtime.changePassword(ORIGINAL, "я".repeat(37)));
        assertThrows(SecurityException.class, () -> runtime.resetPassword("wrong-key", CHANGED));
        assertArrayEquals(original, Files.readAllBytes(directory().resolve("keys.vault")));
        runtime.login("sensei", ORIGINAL);
        Files.writeString(root.resolve("before-password-changes"), "not a directory");
        assertThrows(Exception.class, () -> runtime.changePassword(ORIGINAL, CHANGED));
        assertThrows(Exception.class, () -> runtime.resetPassword(recovery, CHANGED));
        assertArrayEquals(original, Files.readAllBytes(directory().resolve("keys.vault")));
        assertEquals("sensei", runtime.login("sensei", ORIGINAL).get("username"));
    }
    @Test void journalResumesAfterRestartBeforeDatabaseCommit() throws Exception {
        var runtime = setup(); var keys = keys(); UUID owner = UUID.fromString((String) runtime.workspace().get("userId")); runtime.lock();
        LocalPasswords.prepare(directory(), keys, owner, CHANGED, ORIGINAL, null);
        var restarted = new LocalRuntime(directory());
        assertEquals("sensei", restarted.login("sensei", CHANGED).get("username"));
        assertThrows(SecurityException.class, () -> restarted.login("sensei", ORIGINAL));
        assertFalse(Files.exists(directory().resolve("password-change")));
    }
    @Test void journalResumesAfterDatabaseCommitAndAfterVaultPromotion() throws Exception {
        var runtime = setup(); var keys = keys(); var db = database(keys); UUID owner = LocalPasswords.owner(db); runtime.lock();
        LocalPasswords.prepare(directory(), keys, owner, CHANGED, ORIGINAL, null);
        Path pending = directory().resolve("password-change");
        UUID recordId = UUID.fromString(Files.readString(pending.resolve("record.ref")));
        String hash;
        try (var stream = new LocalFiles(pending, keys.documentKey()).open(recordId)) { hash = new ObjectMapper().readTree(stream).path("hash").asText(); }
        try (var connection = db.connect(); var statement = connection.prepareStatement("UPDATE local_user SET password_hash=? WHERE id=?")) {
            statement.setString(1, hash); statement.setObject(2, owner); statement.executeUpdate();
        }
        assertEquals("sensei", new LocalRuntime(directory()).login("sensei", CHANGED).get("username"));
        LocalPasswords.prepare(directory(), keys, owner, ORIGINAL, CHANGED, null);
        Files.move(pending.resolve("keys.vault"), directory().resolve("keys.vault"), StandardCopyOption.REPLACE_EXISTING);
        assertEquals("sensei", new LocalRuntime(directory()).login("sensei", ORIGINAL).get("username"));
        assertFalse(Files.exists(pending));
    }
    @Test void alteredJournalVaultIsRejectedBeforeDatabaseMutation() throws Exception {
        var runtime = setup(); var keys = keys(); var db = database(keys); UUID owner = LocalPasswords.owner(db); runtime.lock();
        byte[] original = Files.readAllBytes(directory().resolve("keys.vault"));
        LocalPasswords.prepare(directory(), keys, owner, CHANGED, ORIGINAL, null);
        Path prepared = directory().resolve("password-change/keys.vault"); byte[] altered = Files.readAllBytes(prepared); altered[40] ^= 1; Files.write(prepared, altered);
        assertThrows(Exception.class, () -> new LocalRuntime(directory()).login("sensei", ORIGINAL));
        assertArrayEquals(original, Files.readAllBytes(directory().resolve("keys.vault")));
        assertTrue(new LocalWorkspace(db).authenticate("sensei", ORIGINAL).isPresent());
    }
    @Test void backupsBeforeAndAfterChangeRestoreWithTheirOwnPasswords() throws Exception {
        var runtime = setup(); String recovery = runtime.recoveryKey();
        runtime.changePassword(ORIGINAL, CHANGED); runtime.login("sensei", CHANGED);
        Path after = root.resolve("after.kclocal"); runtime.backup(after); runtime.lock();
        Path before;
        try (var files = Files.list(root.resolve("before-password-changes"))) { before = files.findFirst().orElseThrow(); }
        Path oldCopy = root.resolve("old-restored"), newCopy = root.resolve("new-restored");
        LocalArchive.restore(before, recovery, oldCopy); LocalArchive.restore(after, recovery, newCopy);
        assertEquals("sensei", new LocalRuntime(oldCopy).login("sensei", ORIGINAL).get("username"));
        assertEquals("sensei", new LocalRuntime(newCopy).login("sensei", CHANGED).get("username"));
    }
}
