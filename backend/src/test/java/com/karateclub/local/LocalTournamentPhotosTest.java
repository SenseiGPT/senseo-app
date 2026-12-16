package com.karateclub.local;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import java.util.Random;
import javax.imageio.ImageIO;
import static org.junit.jupiter.api.Assertions.*;

class LocalTournamentPhotosTest {
    @TempDir Path directory;
    @Test void encryptedOriginalAndSmallThumbnailSurviveRecovery() throws Exception {
        var json = new ObjectMapper(); var source = directory.resolve("source");
        var runtime = new LocalRuntime(source);
        var setup = runtime.onboard("Dojo", "Sensei", "sensei", "a long owner password");
        var event = (LocalTournaments.Tournament) runtime.tournaments("create", json.createObjectNode().put("name", "Cup").put("tournamentDate", LocalDate.now().toString()));
        var image = new BufferedImage(1024, 640, BufferedImage.TYPE_INT_RGB);
        var random = new Random(7);
        for (int y = 0; y < image.getHeight(); y++) for (int x = 0; x < image.getWidth(); x++) image.setRGB(x, y, random.nextInt());
        var file = directory.resolve("Оригинална снимка.png"); assertTrue(ImageIO.write(image, "png", file.toFile()));
        byte[] original = Files.readAllBytes(file); assertTrue(original.length > 1024 * 1024);
        var base = json.createObjectNode().put("id", event.id().toString()).put("file", file.toString());
        var photo = (LocalTournamentPhotos.Photo) runtime.tournaments("photo-upload", base);
        assertEquals("Оригинална снимка.png", photo.title());
        var query = json.createObjectNode().put("photoId", photo.id().toString());
        var content = (LocalTournamentPhotos.Content) runtime.tournaments("photo-content", query);
        assertEquals("image/png", content.contentType()); assertArrayEquals(original, content.data());
        var preview = (LocalTournamentPhotos.Content) runtime.tournaments("photo-thumbnail", query);
        assertEquals("image/jpeg", preview.contentType()); assertTrue(preview.data().length < 512 * 1024);
        var thumbnail = ImageIO.read(new ByteArrayInputStream(preview.data())); assertEquals(512, thumbnail.getWidth()); assertEquals(320, thumbnail.getHeight());
        var invalid = directory.resolve("invalid.png"); Files.writeString(invalid, "not an image");
        assertThrows(java.io.IOException.class, () -> runtime.tournaments("photo-upload", base.deepCopy().put("file", invalid.toString())));
        assertEquals(List.of(photo), runtime.tournaments("photos", base));
        var archive = directory.resolve("club.kclocal"); runtime.backup(archive);
        var restored = new LocalRuntime(directory.resolve("restored")); restored.restore(archive, (String) setup.get("recoveryKey"));
        assertThrows(SecurityException.class, () -> restored.tournaments("photo-content", query));
        restored.login("sensei", "a long owner password");
        assertEquals(List.of(photo), restored.tournaments("photos", base));
        assertArrayEquals(original, ((LocalTournamentPhotos.Content) restored.tournaments("photo-content", query)).data());
        assertArrayEquals(preview.data(), ((LocalTournamentPhotos.Content) restored.tournaments("photo-thumbnail", query)).data());
        try (var objects = Files.list(source.resolve("objects"))) { for (Path object : objects.toList()) assertNotEquals(java.util.Base64.getEncoder().encodeToString(original), java.util.Base64.getEncoder().encodeToString(Files.readAllBytes(object))); }
    }
}
