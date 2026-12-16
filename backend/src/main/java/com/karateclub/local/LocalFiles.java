package com.karateclub.local;

import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.io.*;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.UUID;

/** Immutable authenticated objects. Each bounded chunk is verified before it is returned. */
public final class LocalFiles {
    private static final byte[] MAGIC = {'K','C','F','I','L','E',2,0};
    private static final int CHUNK = 64 * 1024;
    private final Path root;
    private final byte[] key;
    public LocalFiles(Path directory, byte[] key) throws IOException {
        if (key == null || key.length != 32) throw new IllegalArgumentException("A 256-bit document key is required");
        Files.createDirectories(directory);
        root = directory.toRealPath(); this.key = key.clone();
    }
    public UUID write(InputStream source) throws IOException {
        UUID id = UUID.randomUUID();
        byte[] nonce = new byte[8]; new SecureRandom().nextBytes(nonce);
        Path staging = Files.createTempFile(root, ".upload-", ".partial");
        try {
            try (var output = new DataOutputStream(Files.newOutputStream(staging))) {
                output.write(MAGIC); output.write(nonce);
                int counter = 0;
                while (true) {
                    byte[] data = source.readNBytes(CHUNK);
                    byte[] encrypted = crypt(Cipher.ENCRYPT_MODE, id, nonce, counter++, data);
                    output.writeInt(encrypted.length); output.write(encrypted);
                    if (data.length == 0) break;
                    if (counter == Integer.MAX_VALUE) throw new IOException("Document is too large");
                }
            }
            Files.move(staging, path(id), StandardCopyOption.ATOMIC_MOVE);
            return id;
        } finally { Files.deleteIfExists(staging); }
    }
    public InputStream open(UUID id) throws IOException {
        Path file = path(id);
        if (Files.isSymbolicLink(file) || !file.toRealPath().getParent().equals(root)) throw new IOException("File is outside local storage");
        var source = new DataInputStream(Files.newInputStream(file, java.nio.file.LinkOption.NOFOLLOW_LINKS));
        try {
            if (!Arrays.equals(source.readNBytes(8), MAGIC)) throw new IOException("Invalid encrypted document");
            byte[] nonce = source.readNBytes(8);
            if (nonce.length != 8) throw new EOFException("Incomplete document");
            return new InputStream() {
                private byte[] current = new byte[0];
                private int position, counter;
                private boolean ended;
                private boolean availableChunk() throws IOException {
                    if (position < current.length) return true;
                    if (ended) return false;
                    int length = source.readInt();
                    if (length < 16 || length > CHUNK + 16 || counter == Integer.MAX_VALUE) throw new IOException("Invalid document chunk");
                    byte[] encrypted = source.readNBytes(length);
                    if (encrypted.length != length) throw new EOFException("Incomplete document chunk");
                    current = crypt(Cipher.DECRYPT_MODE, id, nonce, counter++, encrypted); position = 0;
                    if (current.length == 0) {
                        ended = true;
                        if (source.read() != -1) throw new IOException("Unexpected document data");
                        return false;
                    }
                    return true;
                }
                @Override public int read() throws IOException { return availableChunk() ? current[position++] & 255 : -1; }
                @Override public int read(byte[] target, int offset, int length) throws IOException {
                    java.util.Objects.checkFromIndexSize(offset, length, target.length);
                    if (length == 0) return 0;
                    if (!availableChunk()) return -1;
                    int count = Math.min(length, current.length - position);
                    System.arraycopy(current, position, target, offset, count); position += count; return count;
                }
                @Override public void close() throws IOException { source.close(); Arrays.fill(current, (byte) 0); }
            };
        } catch (IOException failure) { source.close(); throw failure; }
    }
    private byte[] crypt(int mode, UUID id, byte[] nonce, int counter, byte[] data) throws IOException {
        try {
            // Independent per-object keys prevent nonce reuse across different documents.
            Mac derivation = Mac.getInstance("HmacSHA256");
            derivation.init(new SecretKeySpec(key, "HmacSHA256"));
            byte[] objectKey = derivation.doFinal(ByteBuffer.allocate(24).put(MAGIC)
                .putLong(id.getMostSignificantBits()).putLong(id.getLeastSignificantBits()).array());
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(mode, new SecretKeySpec(objectKey, "AES"), new GCMParameterSpec(128, ByteBuffer.allocate(12).put(nonce).putInt(counter).array()));
            Arrays.fill(objectKey, (byte) 0);
            cipher.updateAAD(ByteBuffer.allocate(24).put(MAGIC).putLong(id.getMostSignificantBits()).putLong(id.getLeastSignificantBits()).array());
            return cipher.doFinal(data);
        } catch (GeneralSecurityException failure) { throw new IOException("Document authentication failed", failure); }
    }
    private Path path(UUID id) { return root.resolve(id.toString()); }

    void deleteSuperseded(UUID id) {
        try { Files.deleteIfExists(path(id)); }
        catch (IOException failure) {
            // The new object is already committed. Retain the old ciphertext if Windows has it open.
        }
    }
}
