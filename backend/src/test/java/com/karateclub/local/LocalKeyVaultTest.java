package com.karateclub.local;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.Path;
import java.nio.file.Files;
import java.security.GeneralSecurityException;
import static org.junit.jupiter.api.Assertions.*;

class LocalKeyVaultTest {
    @TempDir Path directory;
    @Test void passwordAndPortableRecoveryUnlockTheSameKeys() throws Exception {
        Path file = directory.resolve("keys");
        var created = LocalKeyVault.create(file, "original long password".toCharArray());
        var unlocked = LocalKeyVault.unlock(file, "original long password".toCharArray());
        assertEquals(created.keys().databaseFileKey(), unlocked.databaseFileKey());
        assertArrayEquals(created.keys().documentKey(), unlocked.documentKey());
        Path transferred = directory.resolve("other-laptop"); Files.copy(file, transferred);
        assertEquals(unlocked.databasePassword(), LocalKeyVault.recover(transferred, created.recoveryKey()).databasePassword());
        assertThrows(GeneralSecurityException.class, () -> LocalKeyVault.unlock(file, "wrong password".toCharArray()));
        assertThrows(java.nio.file.FileAlreadyExistsException.class, () -> LocalKeyVault.create(file, "another long password".toCharArray()));
        byte[] before = Files.readAllBytes(file);
        assertThrows(GeneralSecurityException.class, () -> LocalKeyVault.resetPassword(file, "invalid", "new long password".toCharArray()));
        assertArrayEquals(before, Files.readAllBytes(file));
        LocalKeyVault.resetPassword(file, created.recoveryKey(), "new long password".toCharArray());
        assertThrows(GeneralSecurityException.class, () -> LocalKeyVault.unlock(file, "original long password".toCharArray()));
        assertEquals(unlocked.databaseFileKey(), LocalKeyVault.unlock(file, "new long password".toCharArray()).databaseFileKey());
        assertEquals(unlocked.databaseFileKey(), LocalKeyVault.recover(file, created.recoveryKey()).databaseFileKey());
        byte[] damaged = Files.readAllBytes(file); damaged[40] ^= 1; Files.write(file, damaged);
        assertThrows(GeneralSecurityException.class, () -> LocalKeyVault.unlock(file, "new long password".toCharArray()));
    }
}
