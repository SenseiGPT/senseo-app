package com.karateclub.local;

import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import java.sql.SQLException;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

/** Provisioning is atomic; the database singleton prevents a second owner on retries. */
public final class LocalWorkspace {
    private final LocalDatabase database;
    private final BCryptPasswordEncoder passwords = new BCryptPasswordEncoder(12);

    public LocalWorkspace(LocalDatabase database) { this.database = database; }

    public record Identity(UUID clubId, UUID userId, UUID coachId, String name) {}

    public Identity create(String name, String displayName, String username, String password) throws SQLException {
        return create(name, displayName, username, password, UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID());
    }
    Identity create(String name, String displayName, String username, String password, UUID club, UUID user, UUID coach) throws SQLException {
        if (name == null || name.isBlank() || name.length() > 120 || displayName == null
                || displayName.isBlank() || displayName.length() > 120 || username == null
                || !username.matches("[A-Za-z0-9_.@-]{3,80}") || password == null
                || password.length() < 12 || password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72) {
            throw new IllegalArgumentException("Enter club, owner, username and a password of 12–72 bytes");
        }
        String hash = passwords.encode(password);
        try (var connection = database.connect()) {
            connection.setAutoCommit(false);
            try {
                try (var statement = connection.prepareStatement("INSERT INTO local_installation(singleton,name) VALUES (1,?)")) {
                    statement.setString(1, name.trim()); statement.executeUpdate();
                }
                try (var statement = connection.prepareStatement("INSERT INTO local_user(id,username,display_name,password_hash,role) VALUES (?,?,?,?,'ADMIN')")) {
                    statement.setObject(1, user); statement.setString(2, username.toLowerCase(Locale.ROOT));
                    statement.setString(3, displayName.trim()); statement.setString(4, hash); statement.executeUpdate();
                }
                try (var statement = connection.prepareStatement("INSERT INTO club(id,name) VALUES (?,?)")) {
                    statement.setObject(1, club); statement.setString(2, name.trim()); statement.executeUpdate();
                }
                try (var statement = connection.prepareStatement("INSERT INTO coach_profile(id,user_id,club_id,full_name) VALUES (?,?,?,?)")) {
                    statement.setObject(1, coach); statement.setObject(2, user); statement.setObject(3, club);
                    statement.setString(4, displayName.trim()); statement.executeUpdate();
                }
                connection.commit();
            } catch (SQLException failure) { connection.rollback(); throw failure; }
        }
        return new Identity(club, user, coach, name.trim());
    }

    public Optional<UUID> authenticate(String username, String password) throws SQLException {
        if (username == null || password == null) return Optional.empty();
        try (var connection = database.connect(); var statement = connection.prepareStatement(
                "SELECT id,password_hash FROM local_user WHERE username=? AND active=TRUE")) {
            statement.setString(1, username.toLowerCase(Locale.ROOT));
            try (var rows = statement.executeQuery()) {
                if (rows.next() && passwords.matches(password, rows.getString("password_hash"))) {
                    return Optional.of(rows.getObject("id", UUID.class));
                }
                return Optional.empty();
            }
        }
    }
}
