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
    @Test void adultAndDivisionCategoriesCanBeCreatedAndUpdated() throws Exception {
        var json = new ObjectMapper();
        var runtime = new LocalRuntime(directory.resolve("categories"));
        runtime.onboard("Dojo", "Sensei", "sensei", "a long owner password");
        var member = (ObjectNode) runtime.memberProfile("save", json.createObjectNode().put("firstName", "Adult").put("lastName", "Member").put("dateOfBirth", "1990-01-01"));
        var tournament = (LocalTournaments.Tournament) runtime.tournaments("create", json.createObjectNode().put("name", "Category Cup").put("tournamentDate", LocalDate.now().plusDays(1).toString()));
        var entry = (ObjectNode) runtime.tournaments("add-entry", json.createObjectNode().put("id", tournament.id().toString()).put("athleteId", member.path("id").asText()).put("ageCategory", "MEN").put("weightCategory", "OVER90"));
        assertEquals("MEN", entry.path("ageCategory").asText());
        for (String category : List.of("WOMEN", "VETERAN", "SECOND_DIVISION")) {
            entry = (ObjectNode) runtime.tournaments("update-entry", json.createObjectNode().put("id", tournament.id().toString()).put("entryId", entry.path("id").asText()).put("revision", entry.path("revision").asInt()).put("ageCategory", category));
            assertEquals(category, entry.path("ageCategory").asText());
            assertEquals("OVER90", entry.path("weightCategory").asText());
        }
        for (String category : List.of("U20", "U25", "U30", "U35", "U40", "U45", "U50", "U55", "U60", "U65", "U70", "U75", "U80", "U85", "U90", "OVER90")) {
            entry = (ObjectNode) runtime.tournaments("update-entry", json.createObjectNode().put("id", tournament.id().toString()).put("entryId", entry.path("id").asText()).put("revision", entry.path("revision").asInt()).put("weightCategory", category));
            assertEquals(category, entry.path("weightCategory").asText());
        }
        var invalid = json.createObjectNode().put("id", tournament.id().toString()).put("entryId", entry.path("id").asText()).put("revision", entry.path("revision").asInt()).put("ageCategory", "UNKNOWN");
        assertThrows(IllegalArgumentException.class, () -> runtime.tournaments("update-entry", invalid));
    }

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
