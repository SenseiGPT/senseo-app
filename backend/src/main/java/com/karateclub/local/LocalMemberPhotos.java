package com.karateclub.local;

import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import java.awt.Color;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.UUID;

final class LocalMemberPhotos {
    private static final int MAX_INPUT = 16 * 1024 * 1024;
    private static final int MAX_STORED = 512 * 1024;
    private static final int MAX_SIDE = 512;
    private final LocalDatabase database;
    private final LocalFiles files;
    private final UUID club;

    LocalMemberPhotos(LocalDatabase database, LocalFiles files, UUID club) {
        this.database = database;
        this.files = files;
        this.club = club;
    }

    byte[] read(UUID memberId) throws Exception {
        UUID photo = new LocalMembers(database, club).get(memberId).photoFileId();
        if (photo == null) return new byte[0];
        try (var source = files.open(photo)) {
            byte[] data = source.readNBytes(MAX_STORED + 1);
            if (data.length > MAX_STORED) throw new IOException("Stored photo exceeds size limit");
            return data;
        }
    }

    UUID replace(UUID memberId, Path input) throws Exception {
        var member = new LocalMembers(database, club).get(memberId);
        byte[] image = readAndResize(input);
        UUID photo = files.write(new ByteArrayInputStream(image));
        try (var connection = database.connect(); var query = connection.prepareStatement(
                "UPDATE athletes SET photo_file_id=?, revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=? AND club_id=? AND revision=?")) {
            query.setObject(1, photo);
            query.setObject(2, memberId);
            query.setObject(3, club);
            query.setLong(4, member.revision());
            if (query.executeUpdate() != 1) throw new IllegalStateException("Member was changed or removed");
        }
        if (member.photoFileId() != null) files.deleteSuperseded(member.photoFileId());
        return photo;
    }

    private static byte[] readAndResize(Path file) throws IOException {
        return thumbnail(readSource(file));
    }
    static byte[] readSource(Path file) throws IOException {
        if (!file.isAbsolute() || !Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS) || Files.size(file) > MAX_INPUT) {
            throw new IOException("Choose a photo up to 16 MB");
        }
        byte[] bytes;
        try (var input = Files.newInputStream(file, LinkOption.NOFOLLOW_LINKS)) {
            bytes = input.readNBytes(MAX_INPUT + 1);
        }
        if (bytes.length > MAX_INPUT) throw new IOException("Photo is too large");
        return bytes;
    }
    static byte[] thumbnail(byte[] bytes) throws IOException {
        try (var source = new MemoryCacheImageInputStream(new ByteArrayInputStream(bytes))) {
            var readers = ImageIO.getImageReaders(source);
            if (!readers.hasNext()) throw new IOException("Unsupported photo format");
            var reader = readers.next();
            try {
                if (!reader.getFormatName().equalsIgnoreCase("JPEG") && !reader.getFormatName().equalsIgnoreCase("PNG")) {
                    throw new IOException("Choose a JPEG or PNG photo");
                }
                reader.setInput(source, true, true);
                int width = reader.getWidth(0), height = reader.getHeight(0);
                if (width < 1 || height < 1 || (long) width * height > 40_000_000L) throw new IOException("Photo dimensions are too large");
                var options = reader.getDefaultReadParam();
                int sample = Math.max(1, Math.max(width, height) / MAX_SIDE);
                options.setSourceSubsampling(sample, sample, 0, 0);
                var decoded = reader.read(0, options);
                double scale = Math.min(1, (double) MAX_SIDE / Math.max(width, height));
                var output = new BufferedImage(Math.max(1, (int) Math.round(width * scale)),
                    Math.max(1, (int) Math.round(height * scale)), BufferedImage.TYPE_INT_RGB);
                var graphics = output.createGraphics();
                try {
                    graphics.setColor(Color.WHITE);
                    graphics.fillRect(0, 0, output.getWidth(), output.getHeight());
                    graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
                    graphics.drawImage(decoded, 0, 0, output.getWidth(), output.getHeight(), null);
                } finally { graphics.dispose(); }
                var encoded = new ByteArrayOutputStream();
                try (var stream = new MemoryCacheImageOutputStream(encoded)) {
                    if (!ImageIO.write(output, "jpeg", stream)) throw new IOException("JPEG encoder unavailable");
                }
                if (encoded.size() > MAX_STORED) throw new IOException("Encoded photo is too large");
                return encoded.toByteArray();
            } finally { reader.dispose(); }
        }
    }
}
