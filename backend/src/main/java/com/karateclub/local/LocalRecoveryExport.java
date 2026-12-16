package com.karateclub.local;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.security.MessageDigest;
import java.util.UUID;

/** Durable, encrypted export copy. Never included as plaintext in a backup. */
final class LocalRecoveryExport {
    private LocalRecoveryExport() {}
    static void save(Path directory, byte[] documentKey, String recoveryKey, boolean exported) throws Exception {
        var files = new LocalFiles(directory.resolve("recovery"), documentKey);
        UUID id = files.write(new ByteArrayInputStream(recoveryKey.getBytes(StandardCharsets.US_ASCII)));
        Files.writeString(directory.resolve("recovery-key.ref"), id.toString(), StandardCharsets.US_ASCII, StandardOpenOption.CREATE_NEW);
        if (exported) markSaved(directory);
    }
    static boolean pending(Path directory) {
        return Files.exists(directory.resolve("recovery-key.ref"), LinkOption.NOFOLLOW_LINKS)
            && !Files.exists(directory.resolve("recovery-key.saved"), LinkOption.NOFOLLOW_LINKS);
    }
    static String read(Path directory, byte[] documentKey) throws Exception {
        Path reference = directory.resolve("recovery-key.ref");
        if (!Files.isRegularFile(reference, LinkOption.NOFOLLOW_LINKS) || Files.size(reference) != 36) throw new IOException("Recovery export unavailable");
        UUID id = UUID.fromString(Files.readString(reference, StandardCharsets.US_ASCII));
        try (var source = new LocalFiles(directory.resolve("recovery"), documentKey).open(id)) {
            byte[] data = source.readNBytes(44);
            String key = new String(data, StandardCharsets.US_ASCII);
            if (data.length != 43 || !key.matches("[A-Za-z0-9_-]{43}")) throw new IOException("Invalid recovery export");
            var keys = LocalKeyVault.recover(directory.resolve("keys.vault"), key);
            if (!MessageDigest.isEqual(documentKey, keys.documentKey())) throw new IOException("Recovery export does not match installation");
            return key;
        }
    }
    static void markSaved(Path directory) throws IOException {
        Path marker = directory.resolve("recovery-key.saved");
        if (!Files.exists(marker, LinkOption.NOFOLLOW_LINKS)) Files.writeString(marker, "exported\n", StandardOpenOption.CREATE_NEW);
    }
}
