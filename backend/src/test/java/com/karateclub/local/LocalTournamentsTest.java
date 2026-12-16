package com.karateclub.local;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;

class LocalTournamentsTest {
    @TempDir Path directory;
    @Test void entriesAndPartialResultsSurviveRecoveryWithRevisionChecks() throws Exception {
        var json = new ObjectMapper();
        var runtime = new LocalRuntime(directory.resolve("source"));
        var setup = runtime.onboard("Dojo", "Sensei", "sensei", "a long owner password");
        var member = (ObjectNode) runtime.memberProfile("save", json.createObjectNode().put("firstName", "Adult").put("lastName", "Member").put("dateOfBirth", "1990-01-01"));
        var tournament = (LocalTournaments.Tournament) runtime.tournaments("create", json.createObjectNode().put("name", "Local Cup").put("tournamentDate", LocalDate.now().plusDays(1).toString()));
        var add = json.createObjectNode().put("id", tournament.id().toString()).put("athleteId", member.path("id").asText()).put("ageCategory", "SENIOR");
        var entry = (ObjectNode) runtime.tournaments("add-entry", add);
        assertThrows(java.sql.SQLException.class, () -> runtime.tournaments("add-entry", add));
        var update = json.createObjectNode().put("id", tournament.id().toString()).put("entryId", entry.path("id").asText()).put("revision", 0).put("notesBefore", "Preparation").put("attended", true).put("placement", "1");
        runtime.tournaments("update-entry", update);
        assertThrows(IllegalStateException.class, () -> runtime.tournaments("update-entry", update));
        var updated = (ObjectNode) runtime.tournaments("update-entry", update.deepCopy().put("revision", 1).put("notesDuring", "Final"));
        assertEquals("Preparation", updated.path("notesBefore").asText());
        assertEquals("SENIOR", updated.path("ageCategory").asText());
        var historyQuery = json.createObjectNode().put("member", member.path("id").asText());
        @SuppressWarnings("unchecked")
        var history = (List<ObjectNode>) runtime.tournaments("history", historyQuery);
        assertEquals(updated, history.get(0));
        var stats = (LocalTournaments.Tournament) runtime.tournaments("get", add);
        assertEquals(1, stats.attendedCount());
        assertEquals(1, stats.totalEntries());
        var archive = directory.resolve("club.kclocal");
        runtime.backup(archive);
        var restored = new LocalRuntime(directory.resolve("target"));
        restored.restore(archive, (String) setup.get("recoveryKey"));
        assertThrows(SecurityException.class, () -> restored.tournaments("list", add));
        restored.login("sensei", "a long owner password");
        assertEquals(history, restored.tournaments("history", historyQuery));
        runtime.tournaments("remove-entry", update);
        assertEquals(List.of(), runtime.tournaments("history", historyQuery));
    }
}
