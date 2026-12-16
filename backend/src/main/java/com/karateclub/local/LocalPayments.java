package com.karateclub.local;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

final class LocalPayments {
    private final LocalDatabase database;
    private final UUID club;
    private final UUID user;

    LocalPayments(LocalDatabase database, UUID club, UUID user) {
        this.database = database;
        this.club = club;
        this.user = user;
    }

    record Payment(UUID id, UUID athleteId, String athleteFullName, String payMonth,
                   boolean paid, String paidAt, String createdAt) {}

    List<Payment> month(String month) throws SQLException {
        return list("p.pay_month=?", validateMonth(month));
    }

    List<Payment> history(UUID member) throws SQLException {
        new LocalMembers(database, club).get(member);
        return list("p.athlete_id=?", member);
    }

    int generate(String month) throws SQLException {
        month = validateMonth(month);
        try (var connection = database.connect()) {
            connection.setAutoCommit(false);
            try {
                List<UUID> missing = new ArrayList<>();
                try (var query = connection.prepareStatement("SELECT a.id FROM athletes a WHERE a.club_id=? AND a.status='ACTIVE' "
                        + "AND NOT EXISTS(SELECT 1 FROM payments p WHERE p.athlete_id=a.id AND p.pay_month=?) ORDER BY a.id")) {
                    query.setObject(1, club);
                    query.setString(2, month);
                    try (var rows = query.executeQuery()) { while (rows.next()) missing.add(rows.getObject(1, UUID.class)); }
                }
                for (UUID id : missing) {
                    try (var query = connection.prepareStatement("INSERT INTO payments(id,athlete_id,pay_month) VALUES (?,?,?)")) {
                        query.setObject(1, UUID.randomUUID());
                        query.setObject(2, id);
                        query.setString(3, month);
                        query.executeUpdate();
                    }
                }
                connection.commit();
                return missing.size();
            } catch (SQLException failure) { connection.rollback(); throw failure; }
        }
    }

    Payment mark(UUID member, String month, boolean paid) throws SQLException {
        month = validateMonth(month);
        new LocalMembers(database, club).get(member);
        try (var connection = database.connect()) {
            connection.setAutoCommit(false);
            try {
                UUID id = null;
                try (var query = connection.prepareStatement("SELECT id FROM payments WHERE athlete_id=? AND pay_month=? FOR UPDATE")) {
                    query.setObject(1, member);
                    query.setString(2, month);
                    try (var rows = query.executeQuery()) { if (rows.next()) id = rows.getObject(1, UUID.class); }
                }
                if (id == null) {
                    id = UUID.randomUUID();
                    try (var query = connection.prepareStatement("INSERT INTO payments(id,athlete_id,pay_month) VALUES (?,?,?)")) {
                        query.setObject(1, id); query.setObject(2, member); query.setString(3, month); query.executeUpdate();
                    }
                }
                try (var query = connection.prepareStatement("UPDATE payments SET paid=?,paid_at=CASE WHEN ? THEN COALESCE(paid_at,CURRENT_TIMESTAMP) ELSE NULL END, recorded_by_user_id=? WHERE id=?")) {
                    query.setBoolean(1, paid); query.setBoolean(2, paid); query.setObject(3, user); query.setObject(4, id); query.executeUpdate();
                }
                connection.commit();
            } catch (SQLException failure) { connection.rollback(); throw failure; }
        }
        String savedMonth = month;
        return history(member).stream().filter(item -> item.payMonth().equals(savedMonth)).findFirst().orElseThrow();
    }

    private List<Payment> list(String condition, Object value) throws SQLException {
        var result = new ArrayList<Payment>();
        try (Connection connection = database.connect(); var query = connection.prepareStatement(
                "SELECT p.*,a.first_name,a.middle_name,a.last_name FROM payments p JOIN athletes a ON a.id=p.athlete_id "
                + "WHERE a.club_id=? AND " + condition + " ORDER BY p.pay_month DESC,a.last_name,a.first_name,p.id")) {
            query.setObject(1, club); query.setObject(2, value);
            try (var rows = query.executeQuery()) {
                while (rows.next()) {
                    String middle = rows.getString("middle_name");
                    String name = rows.getString("first_name") + " " + (middle == null ? "" : middle + " ") + rows.getString("last_name");
                    var paidAt = rows.getObject("paid_at", OffsetDateTime.class);
                    result.add(new Payment(rows.getObject("id", UUID.class), rows.getObject("athlete_id", UUID.class), name,
                        rows.getString("pay_month"), rows.getBoolean("paid"), paidAt == null ? null : paidAt.toString(),
                        rows.getObject("created_at", OffsetDateTime.class).toString()));
                }
            }
        }
        return result;
    }

    private static String validateMonth(String value) {
        if (value == null || !value.matches("[0-9]{4}-(0[1-9]|1[0-2])") || YearMonth.parse(value).getYear() < 1900) {
            throw new IllegalArgumentException("Invalid payment month");
        }
        return value;
    }
}
