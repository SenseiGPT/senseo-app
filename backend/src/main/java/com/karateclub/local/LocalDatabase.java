package com.karateclub.local;

import org.flywaydb.core.Flyway;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.io.IOException;

/** Local, single-workspace persistence. Does not connect to a legacy installation. */
public final class LocalDatabase {
    private final String url;
    private final String password;
    @FunctionalInterface interface BeforeMigration { void backup(LocalDatabase database) throws Exception; }

    public LocalDatabase(Path directory, String password, String filePassword) throws IOException {
        this(directory, password, filePassword, null);
    }
    LocalDatabase(Path directory, String password, String filePassword, BeforeMigration beforeMigration) throws IOException {
        if (password == null || password.length() < 32) {
            throw new IllegalArgumentException("A generated database password is required");
        }
        if (filePassword == null || !filePassword.matches("[A-Za-z0-9_-]{43,}")) {
            throw new IllegalArgumentException("An independent generated file encryption key is required");
        }
        if (filePassword.equals(password)) {
            throw new IllegalArgumentException("Database and file encryption keys must be independent");
        }
        Path root = directory.toAbsolutePath().normalize();
        Files.createDirectories(root);
        boolean existing = Files.isRegularFile(root.resolve("club.mv.db"));
        String file = root.resolve("club").toString().replace('\\', '/');
        if (file.contains(";")) throw new IllegalArgumentException("Unsupported database directory");
        // H2 expects the file encryption key and SQL-user password separated by a space.
        this.password = filePassword + " " + password;
        this.url = "jdbc:h2:file:" + file + ";CIPHER=AES;DATABASE_TO_LOWER=TRUE;DB_CLOSE_ON_EXIT=FALSE";
        var flyway = Flyway.configure().dataSource(url, "club", this.password)
            .locations("classpath:db/local").cleanDisabled(true).load();
        if (existing && beforeMigration != null && flyway.info().pending().length > 0) {
            try { beforeMigration.backup(this); }
            catch (Exception failure) { throw new IOException("Database migration stopped because its backup failed", failure); }
        }
        flyway.migrate();
    }

    public Connection connect() throws SQLException {
        return DriverManager.getConnection(url, "club", password);
    }

    void backup(Path destination) throws SQLException {
        String file = destination.toAbsolutePath().toString().replace('\\', '/').replace("'", "''");
        try (var connection = connect(); var statement = connection.createStatement()) {
            statement.execute("BACKUP TO '" + file + "'");
        }
    }
}
