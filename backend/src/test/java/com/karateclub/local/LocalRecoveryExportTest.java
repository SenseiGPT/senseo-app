package com.karateclub.local;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.zip.ZipInputStream;
import static org.junit.jupiter.api.Assertions.*;

class LocalRecoveryExportTest {
    @TempDir Path directory;
    @Test void interruptedSetupKeepsAnEncryptedExportAcrossRestartAndPortableRecovery() throws Exception {
        var source = directory.resolve("source"); var runtime = new LocalRuntime(source);
        var setup = runtime.onboard("Dojo", "Sensei", "sensei", "a long owner password");
        String recovery = (String) setup.get("recoveryKey");
        assertEquals(true, runtime.workspace().get("recoveryKeyPending"));
        assertEquals(recovery, runtime.recoveryKey());
        try (var files = Files.walk(source)) {
            for (var file : files.filter(Files::isRegularFile).toList()) assertFalse(new String(Files.readAllBytes(file), java.nio.charset.StandardCharsets.ISO_8859_1).contains(recovery));
        }
        runtime.lock(); assertThrows(SecurityException.class, runtime::recoveryKey);
        var restarted = new LocalRuntime(source);
        assertThrows(SecurityException.class, restarted::recoveryKeySaved);
        assertEquals(true, restarted.login("sensei", "a long owner password").get("recoveryKeyPending"));
        assertEquals(recovery, restarted.recoveryKey());
        restarted.recoveryKeySaved(); restarted.recoveryKeySaved();
        assertEquals(false, restarted.workspace().get("recoveryKeyPending"));
        var archive = directory.resolve("club.kclocal"); restarted.backup(archive);
        try (var zip = new ZipInputStream(Files.newInputStream(archive))) {
            java.util.zip.ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) assertFalse(entry.getName().startsWith("recovery"));
        }
        var restored = new LocalRuntime(directory.resolve("restored")); restored.restore(archive, recovery);
        assertEquals(false, restored.login("sensei", "a long owner password").get("recoveryKeyPending"));
        assertEquals(recovery, restored.recoveryKey());
        String id = Files.readString(source.resolve("recovery-key.ref"));
        Path object = source.resolve("recovery").resolve(id); byte[] bytes = Files.readAllBytes(object); bytes[bytes.length / 2] ^= 1; Files.write(object, bytes);
        assertThrows(java.io.IOException.class, restarted::recoveryKey);
    }
}
