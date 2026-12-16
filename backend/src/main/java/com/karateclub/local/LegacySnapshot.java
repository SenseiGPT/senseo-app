package com.karateclub.local;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.sql.Connection;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** A bounded, consistent PostgreSQL read snapshot. No source DDL or writes. */
record LegacySnapshot(String schema, Map<String, List<ObjectNode>> tables) {
    private static final ObjectMapper JSON = new ObjectMapper().enable(com.fasterxml.jackson.databind.DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS);
    static ObjectNode decode(String json) throws Exception { return JSON.readValue(json, ObjectNode.class); }
    List<ObjectNode> rows(String table) { return tables.getOrDefault(table, List.of()); }
    static LegacySnapshot read(Connection source, String schema) throws Exception {
        if (!schema.matches("[a-z][a-z0-9_]{0,62}")) throw new IllegalArgumentException("Invalid source schema");
        source.setReadOnly(true);
        source.setTransactionIsolation(Connection.TRANSACTION_REPEATABLE_READ);
        source.setAutoCommit(false);
        try {
            try (var query = source.createStatement(); var rows = query.executeQuery("SHOW transaction_read_only")) {
                if (!rows.next() || !rows.getString(1).equals("on")) throw new IllegalStateException("Source must be read only");
            }
            var tables = new LinkedHashMap<String, List<ObjectNode>>();
            var names = new ArrayList<String>();
            try (var query = source.prepareStatement("SELECT table_name FROM information_schema.tables WHERE table_schema=? AND table_type='BASE TABLE' ORDER BY table_name")) {
                query.setString(1, schema); try (var rows = query.executeQuery()) { while (rows.next()) names.add(rows.getString(1)); }
            }
            if (!names.containsAll(List.of("club", "coach_profile", "athletes", "stored_file", "belt_exam"))) throw new IllegalArgumentException("Unsupported legacy schema");
            long[] budget = {0};
            for (String name : names) {
                if (!name.matches("[a-z][a-z0-9_]{0,62}")) throw new IllegalArgumentException("Unsupported table identifier");
                tables.put(name, readRows(source, "SELECT row_to_json(t)::text FROM \"" + schema + "\".\"" + name + "\" t", null, budget));
            }
            String tenant;
            try (var query = source.prepareStatement("SELECT id FROM public.tenant WHERE schema_name=? AND status='ACTIVE'")) {
                query.setString(1, schema); try (var rows = query.executeQuery()) { if (!rows.next()) throw new IllegalStateException("Source workspace is inactive"); tenant = rows.getString(1); }
            }
            tables.put("_public_app_user", readRows(source, "SELECT row_to_json(t)::text FROM public.app_user t WHERE tenant_id=?", UUID.fromString(tenant), budget));
            tables.put("_schema_columns", readRows(source, "SELECT row_to_json(t)::text FROM information_schema.columns t WHERE table_schema=?", schema, budget));
            tables.put("_schema_constraints", readRows(source, "SELECT row_to_json(t)::text FROM information_schema.table_constraints t WHERE table_schema=?", schema, budget));
            tables.put("_schema_key_columns", readRows(source, "SELECT row_to_json(t)::text FROM information_schema.key_column_usage t WHERE table_schema=?", schema, budget));
            tables.put("_schema_references", readRows(source, "SELECT row_to_json(t)::text FROM information_schema.referential_constraints t WHERE constraint_schema=?", schema, budget));
            return new LegacySnapshot(schema, tables);
        } finally { source.rollback(); }
    }
    private static List<ObjectNode> readRows(Connection source, String sql, Object parameter, long[] budget) throws Exception {
        var result = new ArrayList<ObjectNode>();
        try (var query = source.prepareStatement(sql)) {
            query.setFetchSize(200); if (parameter != null) query.setObject(1, parameter);
            try (var rows = query.executeQuery()) { while (rows.next()) {
                String json = rows.getString(1); budget[0] += json.length() * 2L;
                if (budget[0] > 64L * 1024 * 1024 || result.size() >= 100000) throw new IllegalArgumentException("Legacy snapshot exceeds conversion limit");
                result.add(decode(json));
            } }
        }
        return result;
    }
}
