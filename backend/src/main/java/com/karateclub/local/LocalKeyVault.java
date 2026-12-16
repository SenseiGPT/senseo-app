package com.karateclub.local;

import javax.crypto.Cipher;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;

/** Portable envelopes. No database or document key is stored in plaintext. */
public final class LocalKeyVault {
    private static final byte[] MAGIC = {'K','C','V','A','U','L','T',1};
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final int WRAP_SIZE = 12 + 96 + 16;
    private static final int SIZE = MAGIC.length + 16 + WRAP_SIZE * 2;
    static final int ENVELOPE_SIZE = SIZE;
    private LocalKeyVault() {}

    public record Keys(String databasePassword, String databaseFileKey, byte[] documentKey) {
        public Keys { documentKey = documentKey.clone(); }
        @Override public byte[] documentKey() { return documentKey.clone(); }
        @Override public String toString() { return "Keys[redacted]"; }
    }
    public record Created(Keys keys, String recoveryKey) {
        @Override public String toString() { return "Created[redacted]"; }
    }
    public static Created create(Path file, char[] password) throws IOException, GeneralSecurityException {
        validatePassword(password);
        byte[] raw = random(96), recovery = random(32), salt = random(16);
        try {
            byte[] passwordKey = derive(password, salt);
            try {
                byte[] contents = ByteBuffer.allocate(SIZE).put(MAGIC).put(salt)
                    .put(wrap(raw, passwordKey, (byte) 1)).put(wrap(raw, recovery, (byte) 2)).array();
                Files.createDirectories(file.toAbsolutePath().getParent());
                // Never overwrite an existing installation, even under concurrent setup.
                Files.write(file, contents, java.nio.file.StandardOpenOption.CREATE_NEW);
                return new Created(keys(raw), encode(recovery));
            } finally { Arrays.fill(passwordKey, (byte) 0); }
        } finally { Arrays.fill(raw, (byte) 0); Arrays.fill(recovery, (byte) 0); }
    }
    public static Keys unlock(Path file, char[] password) throws IOException, GeneralSecurityException {
        byte[] envelope = read(file), key = derive(password, Arrays.copyOfRange(envelope, 8, 24));
        try { return decryptKeys(envelope, key, 24, (byte) 1); }
        finally { Arrays.fill(key, (byte) 0); }
    }
    public static Keys recover(Path file, String recoveryKey) throws IOException, GeneralSecurityException {
        byte[] key;
        try { key = Base64.getUrlDecoder().decode(recoveryKey); }
        catch (IllegalArgumentException failure) { throw new GeneralSecurityException("Invalid recovery key"); }
        if (key.length != 32) throw new GeneralSecurityException("Invalid recovery key");
        try { return decryptKeys(read(file), key, 24 + WRAP_SIZE, (byte) 2); }
        finally { Arrays.fill(key, (byte) 0); }
    }
    public static void resetPassword(Path file, String recoveryKey, char[] newPassword)
            throws IOException, GeneralSecurityException {
        validatePassword(newPassword);
        // Verify recovery before changing anything, preserving the original recovery envelope.
        recover(file, recoveryKey);
        byte[] original = read(file), recovery = Base64.getUrlDecoder().decode(recoveryKey);
        byte[] raw = unwrap(Arrays.copyOfRange(original, 24 + WRAP_SIZE, SIZE), recovery, (byte) 2);
        byte[] salt = random(16), key = derive(newPassword, salt);
        Path temporary = Files.createTempFile(file.toAbsolutePath().getParent(), ".vault-", ".partial");
        try {
            Files.write(temporary, ByteBuffer.allocate(SIZE).put(MAGIC).put(salt)
                .put(wrap(raw, key, (byte) 1)).put(original, 24 + WRAP_SIZE, WRAP_SIZE).array());
            Files.move(temporary, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } finally {
            Arrays.fill(raw, (byte) 0); Arrays.fill(key, (byte) 0); Arrays.fill(recovery, (byte) 0);
            Files.deleteIfExists(temporary);
        }
    }
    static void changePassword(Path file, char[] currentPassword, char[] newPassword)
            throws IOException, GeneralSecurityException {
        validatePassword(newPassword);
        byte[] original = read(file), oldKey = derive(currentPassword, Arrays.copyOfRange(original, 8, 24));
        byte[] raw;
        try { raw = unwrap(Arrays.copyOfRange(original, 24, 24 + WRAP_SIZE), oldKey, (byte) 1); }
        finally { Arrays.fill(oldKey, (byte) 0); }
        byte[] salt = random(16), key = derive(newPassword, salt);
        Path temporary = Files.createTempFile(file.toAbsolutePath().getParent(), ".vault-", ".partial");
        try {
            Files.write(temporary, ByteBuffer.allocate(SIZE).put(MAGIC).put(salt)
                .put(wrap(raw, key, (byte) 1)).put(original, 24 + WRAP_SIZE, WRAP_SIZE).array());
            Files.move(temporary, file, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } finally {
            Arrays.fill(raw, (byte) 0); Arrays.fill(key, (byte) 0); Files.deleteIfExists(temporary);
        }
    }
    private static byte[] read(Path file) throws IOException {
        if (Files.size(file) != SIZE) throw new IOException("Invalid local key file");
        byte[] bytes = Files.readAllBytes(file);
        if (bytes.length != SIZE || !Arrays.equals(MAGIC, Arrays.copyOf(bytes, 8))) throw new IOException("Invalid local key file");
        return bytes;
    }
    private static Keys decryptKeys(byte[] envelope, byte[] key, int start, byte purpose) throws GeneralSecurityException {
        byte[] raw = unwrap(Arrays.copyOfRange(envelope, start, start + WRAP_SIZE), key, purpose);
        try { return keys(raw); } finally { Arrays.fill(raw, (byte) 0); }
    }
    private static Keys keys(byte[] raw) {
        return new Keys(encode(Arrays.copyOfRange(raw, 0, 32)), encode(Arrays.copyOfRange(raw, 32, 64)), Arrays.copyOfRange(raw, 64, 96));
    }
    private static byte[] derive(char[] password, byte[] salt) throws GeneralSecurityException {
        if (password == null || password.length > 1024) throw new GeneralSecurityException("Invalid password");
        PBEKeySpec spec = new PBEKeySpec(password, salt, 600_000, 256);
        try { return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded(); }
        finally { spec.clearPassword(); }
    }
    private static byte[] wrap(byte[] raw, byte[] key, byte purpose) throws GeneralSecurityException {
        byte[] nonce = random(12);
        Cipher cipher = cipher(Cipher.ENCRYPT_MODE, key, nonce, purpose);
        return ByteBuffer.allocate(WRAP_SIZE).put(nonce).put(cipher.doFinal(raw)).array();
    }
    private static byte[] unwrap(byte[] wrapped, byte[] key, byte purpose) throws GeneralSecurityException {
        return cipher(Cipher.DECRYPT_MODE, key, Arrays.copyOf(wrapped, 12), purpose)
            .doFinal(Arrays.copyOfRange(wrapped, 12, wrapped.length));
    }
    private static Cipher cipher(int mode, byte[] key, byte[] nonce, byte purpose) throws GeneralSecurityException {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(mode, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, nonce));
        cipher.updateAAD(MAGIC); cipher.updateAAD(new byte[]{purpose}); return cipher;
    }
    private static void validatePassword(char[] password) {
        if (password == null || password.length < 12 || password.length > 1024) throw new IllegalArgumentException("Use a password of at least 12 characters");
    }
    private static byte[] random(int size) { byte[] bytes = new byte[size]; RANDOM.nextBytes(bytes); return bytes; }
    private static String encode(byte[] bytes) { return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes); }
}
