package com.karateclub.local;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.Path;
import static org.junit.jupiter.api.Assertions.*;

class LocalRuntimeTest {
    @TempDir Path directory;
    @Test void portableArchiveRestoresProfileAndDocumentAndRefusesOverwrite() throws Exception {
        Path source = directory.resolve("source"), target = directory.resolve("target");
        var first = new LocalRuntime(source);
        var setup = first.onboard("Local Dojo", "Sensei Owner", "Sensei", "a long owner password");
        String recovery = (String) setup.get("recoveryKey");
        byte[] key = LocalKeyVault.recover(source.resolve("keys.vault"), recovery).documentKey();
        byte[] bytes = {1, 3, 5, 7};
        var objectId = new LocalFiles(source.resolve("objects"), key).write(new java.io.ByteArrayInputStream(bytes));
        var memberInput = new LocalMembers.Input("Мария", "Иванова", "Петрова", java.time.LocalDate.of(2010, 3, 5),
                com.karateclub.local.model.ProgramGroup.SMALL_GROUP,
                com.karateclub.local.model.AthleteStatus.ACTIVE);
        var member = first.saveMember(null, -1, memberInput);
        first.saveMember(member, 0, memberInput);
        assertThrows(IllegalStateException.class, () -> first.saveMember(member, 0, memberInput));
        Path png = directory.resolve("photo.png");
        var image = new java.awt.image.BufferedImage(1024, 640, java.awt.image.BufferedImage.TYPE_INT_RGB);
        assertTrue(javax.imageio.ImageIO.write(image, "png", png.toFile()));
        var originalPhotoId = first.saveMemberPhoto(member, png);
        var photoId = first.saveMemberPhoto(member, png);
        assertNotEquals(originalPhotoId, photoId);
        assertFalse(java.nio.file.Files.exists(source.resolve("objects").resolve(originalPhotoId.toString())));
        byte[] photo = first.memberPhoto(member);
        var storedImage = javax.imageio.ImageIO.read(new java.io.ByteArrayInputStream(photo));
        assertEquals(512, storedImage.getWidth());
        assertEquals(320, storedImage.getHeight());
        Path invalid = directory.resolve("invalid.png");
        java.nio.file.Files.writeString(invalid, "not an image");
        assertThrows(java.io.IOException.class, () -> first.saveMemberPhoto(member, invalid));
        assertArrayEquals(photo, first.memberPhoto(member));
        var json = new com.fasterxml.jackson.databind.ObjectMapper();
        var month = json.createObjectNode().put("month", "2026-12");
        assertEquals(1, first.payments("generate", month));
        assertEquals(0, first.payments("generate", month));
        var mark = month.deepCopy().put("member", member.toString()).put("paid", true);
        var paid = (LocalPayments.Payment) first.payments("mark", mark);
        assertTrue(paid.paid());
        assertNotNull(paid.paidAt());
        assertEquals(paid, first.payments("mark", mark));
        var cancelled = (LocalPayments.Payment) first.payments("mark", mark.deepCopy().put("paid", false));
        assertFalse(cancelled.paid());
        assertNull(cancelled.paidAt());
        var repaid = first.payments("mark", mark);
        Path documentSource = directory.resolve("original.pdf");
        byte[] documentBytes = "%PDF-1.4\nOriginal member document\n%%EOF".getBytes(java.nio.charset.StandardCharsets.UTF_8);
        java.nio.file.Files.write(documentSource, documentBytes);
        var documentInput = json.createObjectNode().put("member", member.toString()).put("file", documentSource.toString())
            .put("title", "Medical certificate").put("type", "MEDICAL_CERTIFICATE").put("expiresAt", "2030-12-01");
        var uploaded = (LocalDocuments.Document) first.documents("upload", documentInput);
        var clubInput = documentInput.deepCopy().putNull("member").put("category", "CLUB_LEGAL").put("title", "Club audit");
        var clubDocument = (LocalDocuments.Document) first.documents("upload", clubInput);
        assertNull(clubDocument.athleteId());
        assertEquals("CLUB_LEGAL", clubDocument.category());
        assertThrows(IllegalArgumentException.class, () -> first.documents("upload", clubInput.deepCopy().put("member", member.toString())));
        assertEquals(documentBytes.length, uploaded.fileSize());
        var archived = (LocalDocuments.Document) first.documents("upload", documentInput);
        first.documents("archive", json.createObjectNode().put("id", archived.id().toString()).put("revision", archived.revision()));
        assertThrows(IllegalStateException.class, () -> first.documents("archive", json.createObjectNode().put("id", archived.id().toString()).put("revision", archived.revision())));
        assertThrows(IllegalArgumentException.class, () -> first.payments("month", json.createObjectNode().put("month", "2026-13")));
        assertThrows(IllegalStateException.class, () -> first.payments("mark", mark.deepCopy().put("member", java.util.UUID.randomUUID().toString())));
        Path archive = directory.resolve("club.kclocal");
        first.backup(archive);
        assertThrows(java.io.IOException.class, () -> first.backup(archive));
        var restored = new LocalRuntime(target);
        assertThrows(java.security.GeneralSecurityException.class, () -> restored.restore(archive, "incorrect"));
        assertFalse(java.nio.file.Files.exists(target));
        Path damaged = directory.resolve("damaged.kclocal");
        byte[] contents = java.nio.file.Files.readAllBytes(archive);
        contents[contents.length - 1] ^= 1;
        java.nio.file.Files.write(damaged, contents);
        assertThrows(java.io.IOException.class, () -> restored.restore(damaged, recovery));
        assertFalse(java.nio.file.Files.exists(target));
        restored.restore(archive, recovery);
        assertEquals(false, restored.status().get("unlocked"));
        assertThrows(SecurityException.class, () -> restored.listMembers("", 0));
        assertThrows(SecurityException.class, () -> restored.saveMember(null, -1, memberInput));
        assertThrows(SecurityException.class, () -> restored.memberPhoto(member));
        assertThrows(SecurityException.class, () -> restored.payments("month", month));
        assertThrows(SecurityException.class, () -> restored.documents("list", documentInput));
        var restoredProfile = new java.util.HashMap<>(first.workspace());
        restoredProfile.put("recoveryKeyPending", false);
        assertEquals(restoredProfile, restored.login("sensei", "a long owner password"));
        var recoveredMember = restored.listMembers("мАрИЯ", 0).items().get(0);
        assertEquals(member, recoveredMember.id());
        assertEquals(3, recoveredMember.revision());
        assertEquals(photoId, recoveredMember.photoFileId());
        assertArrayEquals(photo, restored.memberPhoto(member));
        @SuppressWarnings("unchecked")
        var recoveredPayments = (java.util.List<LocalPayments.Payment>) restored.payments("month", month);
        assertEquals(repaid, recoveredPayments.get(0));
        @SuppressWarnings("unchecked")
        var documents = (java.util.List<LocalDocuments.Document>) restored.documents("list", documentInput);
        assertEquals(java.util.List.of(uploaded), documents);
        @SuppressWarnings("unchecked")
        var catalog = (java.util.List<LocalDocuments.Document>) restored.documents("list", json.createObjectNode());
        assertEquals(2, catalog.size());
        assertTrue(catalog.contains(clubDocument));
        Path clubDownload = directory.resolve("club-audit.pdf");
        restored.documents("download", json.createObjectNode().put("id", clubDocument.id().toString()).put("destination", clubDownload.toString()));
        assertArrayEquals(documentBytes, java.nio.file.Files.readAllBytes(clubDownload));
        Path download = directory.resolve("downloaded.pdf");
        var downloadInput = json.createObjectNode().put("id", uploaded.id().toString()).put("destination", download.toString());
        restored.documents("download", downloadInput);
        assertArrayEquals(documentBytes, java.nio.file.Files.readAllBytes(download));
        assertThrows(java.io.IOException.class, () -> restored.documents("download", downloadInput));
        assertThrows(IllegalStateException.class, () -> restored.documents("download", downloadInput.deepCopy().put("id", archived.id().toString())));
        assertEquals("Иванова", recoveredMember.middleName());
        assertTrue(restored.listMembers("%", 0).items().isEmpty());
        try (var stream = new LocalFiles(target.resolve("objects"), key).open(objectId)) {
            assertArrayEquals(bytes, stream.readAllBytes());
        }
        assertThrows(java.io.IOException.class, () -> restored.restore(archive, recovery));
    }
    @Test void newProcessStartsLockedAndKeepsTheOriginalClubAfterLogin() throws Exception {
        Path data = directory.resolve("installation");
        var first = new LocalRuntime(data);
        assertEquals(false, first.status().get("initialized"));
        assertThrows(SecurityException.class, first::workspace);
        var setup = first.onboard("Local Dojo", "Sensei Owner", "Sensei", "a long owner password");
        var original = first.workspace();
        assertNotNull(setup.get("recoveryKey"));
        first.lock();
        assertThrows(SecurityException.class, first::workspace);
        var second = new LocalRuntime(data);
        assertEquals(false, second.status().get("unlocked"));
        assertThrows(Exception.class, () -> second.login("sensei", "wrong password"));
        assertEquals(false, second.status().get("unlocked"));
        assertEquals(original, second.login("sensei", "a long owner password"));
        assertFalse(second.workspace().containsKey("tenantId"));
        assertThrows(IllegalStateException.class, () -> second.onboard("Other", "Other", "other", "another password"));
    }
}
