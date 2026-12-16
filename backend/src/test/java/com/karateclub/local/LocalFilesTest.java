package com.karateclub.local;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.Files;
import java.nio.file.Path;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Arrays;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.*;

class LocalFilesTest {
    @TempDir Path root;
    @Test void authenticatesChunksAndRejectsRenamingTruncationAndWrongKeys() throws Exception {
        byte[] key = new byte[32]; new java.security.SecureRandom().nextBytes(key);
        var storage = new LocalFiles(root, key);
        byte[] original = new byte[200_000]; new java.security.SecureRandom().nextBytes(original);
        UUID id = storage.write(new ByteArrayInputStream(original));
        try (var stream = storage.open(id)) { assertArrayEquals(original, stream.readAllBytes()); }
        byte[] ciphertext = Files.readAllBytes(root.resolve(id.toString()));
        assertFalse(Arrays.equals(ciphertext, original));
        UUID swapped = UUID.randomUUID(); Files.write(root.resolve(swapped.toString()), ciphertext);
        assertThrows(IOException.class, () -> { try (var stream = storage.open(swapped)) { stream.readAllBytes(); } });
        assertThrows(IOException.class, () -> { try (var stream = new LocalFiles(root, new byte[32]).open(id)) { stream.readAllBytes(); } });
        byte[] damaged = ciphertext.clone(); damaged[40] ^= 1; Files.write(root.resolve(id.toString()), damaged);
        assertThrows(IOException.class, () -> { try (var stream = storage.open(id)) { stream.readAllBytes(); } });
        Files.write(root.resolve(id.toString()), Arrays.copyOf(ciphertext, ciphertext.length - 20));
        assertThrows(IOException.class, () -> { try (var stream = storage.open(id)) { stream.readAllBytes(); } });
    }
    @Test void emptyDocumentStillRequiresAuthentication() throws Exception {
        var storage = new LocalFiles(root, new byte[32]);
        UUID id = storage.write(new ByteArrayInputStream(new byte[0]));
        try (var stream = storage.open(id)) { assertEquals(-1, stream.read()); }
        byte[] bytes = Files.readAllBytes(root.resolve(id.toString())); bytes[bytes.length - 1] ^= 1;
        Files.write(root.resolve(id.toString()), bytes);
        assertThrows(IOException.class, () -> { try (var stream = storage.open(id)) { stream.read(); } });
    }
}
