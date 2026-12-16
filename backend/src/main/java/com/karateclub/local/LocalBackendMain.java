package com.karateclub.local;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Map;
import java.util.UUID;

/** JSON-line RPC over inherited pipes; no HTTP port, Keycloak, tenant or Docker. */
public final class LocalBackendMain {
    public static void main(String[] args) throws Exception {
        if (args.length != 1) throw new IllegalArgumentException("Provide the standalone data directory");
        PrintStream responses = new PrintStream(System.out, true, StandardCharsets.UTF_8);
        System.setOut(System.err); // Library diagnostics cannot corrupt protocol replies.
        var runtime = new LocalRuntime(Path.of(args[0]));
        var mapper = new ObjectMapper();
        var reader = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        StringBuilder buffer = new StringBuilder();
        int next;
        while ((next = reader.read()) != -1) {
            if (next != '\n') {
                if (buffer.length() >= 65536) throw new IllegalArgumentException("Local request is too large");
                buffer.append((char) next); continue;
            }
            String id = "", action = "";
            try {
                var request = mapper.readTree(buffer.toString());
                id = request.path("id").asText();
                var input = request.path("input");
                action = request.path("action").asText();
                Object result = switch (action) {
                    case "legacy-export" -> LegacyMigration.export(input);
                    case "status" -> runtime.status();
                    case "onboard" -> runtime.onboard(input.path("club").asText(), input.path("owner").asText(),
                        input.path("username").asText(), input.path("password").asText());
                    case "login" -> runtime.login(input.path("username").asText(), input.path("password").asText());
                    case "password-change" -> runtime.changePassword(input.path("currentPassword").asText(), input.path("password").asText());
                    case "password-reset" -> runtime.resetPassword(input.path("recoveryKey").asText(), input.path("password").asText());
                    case "workspace" -> runtime.workspace();
                    case "member-profile" -> runtime.memberProfile(input.path("operation").asText(), input);
                    case "payments" -> runtime.payments(input.path("operation").asText(), input);
                    case "documents" -> runtime.documents(input.path("operation").asText(), input);
                    case "training" -> runtime.training(input.path("operation").asText(), input);
                    case "tournaments" -> runtime.tournaments(input.path("operation").asText(), input);
                    case "exams" -> runtime.exams(input.path("operation").asText(), input);
                    case "camps" -> runtime.camps(input.path("operation").asText(), input);
                    case "recovery-key" -> runtime.recoveryKey();
                    case "recovery-key-saved" -> { runtime.recoveryKeySaved(); yield Map.of("saved", true); }
                    case "member-photo" -> runtime.memberPhoto(UUID.fromString(input.path("id").asText()));
                    case "member-photo-save" -> Map.of("id", runtime.saveMemberPhoto(UUID.fromString(input.path("id").asText()), Path.of(input.path("file").asText())));
                    case "backup" -> { runtime.backup(Path.of(input.path("file").asText())); yield Map.of("created", true); }
                    case "restore" -> { runtime.restore(Path.of(input.path("file").asText()), input.path("recoveryKey").asText()); yield Map.of("restored", true); }
                    case "lock" -> { runtime.lock(); yield Map.of("locked", true); }
                    default -> throw new IllegalArgumentException("Unknown local action");
                };
                responses.println(mapper.writeValueAsString(Map.of("id", id, "ok", true, "result", result)));
            } catch (Exception failure) {
                System.err.println("Local operation failed: " + failure.getClass().getName());
                if (failure instanceof java.sql.SQLException sql) System.err.println("Local SQL error code: " + sql.getErrorCode() + " state: " + sql.getSQLState());
                // Never include SQL, keys, credentials or submitted requests in errors.
                responses.println(mapper.writeValueAsString(Map.of("id", id, "ok", false,
                    "error", "Local operation failed; check the password or installation state",
                    "code", failure instanceof LocalPasswords.AccessFailure access ? access.code
                        : action.equals("login") ? "LOCAL_DATA_ERROR" : "LOCAL_OPERATION_FAILED")));
            } finally { buffer.setLength(0); }
        }
        runtime.lock();
    }

}
