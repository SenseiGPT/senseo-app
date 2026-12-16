package com.karateclub.local;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.Path;
import java.time.LocalDate;
import static org.junit.jupiter.api.Assertions.*;

class LocalExamsTest {
    @TempDir Path directory;
    private final ObjectMapper json = new ObjectMapper();
    @Test void paymentGuardsAtomicCompletionAndRecovery() throws Exception {
        var runtime = new LocalRuntime(directory.resolve("source"));
        var setup = runtime.onboard("Dojo", "Sensei", "sensei", "a long owner password");
        String[] people = new String[3];
        for (int i = 0; i < people.length; i++) people[i] = ((ObjectNode) runtime.memberProfile("save", json.createObjectNode().put("firstName", "Adult" + i).put("lastName", "Member").put("dateOfBirth", "1990-01-01"))).path("id").asText();
        var exam = (ObjectNode) runtime.exams("create", json.createObjectNode().put("title", "Belt exam").put("examDate", LocalDate.now().minusDays(1).toString()));
        var base = json.createObjectNode().put("id", exam.path("exam").path("id").asText());
        var price = base.deepCopy().put("revision", 0).put("rank", "ORANGE_8").put("examFee", 20).put("beltPrice", 10);
        runtime.exams("price", price);
        assertThrows(IllegalStateException.class, () -> runtime.exams("price", price));
        assertThrows(IllegalArgumentException.class, () -> runtime.exams("price", price.deepCopy().put("revision", 1).put("examFee", -1)));
        for (int i = 0; i < people.length; i++) runtime.exams("participant", base.deepCopy().put("revision", i + 1).put("athleteId", people[i]).put("targetRank", "ORANGE_8"));
        runtime.exams("payment", base.deepCopy().put("revision", 4).put("athleteId", people[0]).put("examPaid", true).put("beltPaid", false));
        assertThrows(IllegalStateException.class, () -> runtime.exams("price", price.deepCopy().put("revision", 5).put("examFee", 21)));
        assertThrows(IllegalStateException.class, () -> runtime.exams("remove", base.deepCopy().put("revision", 5).put("athleteId", people[0])));
        var complete = base.deepCopy().put("revision", 5);
        var results = complete.putArray("results");
        results.addObject().put("athleteId", people[0]).put("outcome", "PASSED");
        results.addObject().put("athleteId", people[1]).put("outcome", "FAILED");
        results.addObject().put("athleteId", people[1]).put("outcome", "ABSENT");
        assertThrows(IllegalArgumentException.class, () -> runtime.exams("complete", complete));
        assertEquals("WHITE", ((ObjectNode) runtime.memberProfile("get", json.createObjectNode().put("id", people[0]))).path("beltRank").asText());
        assertTrue(((ObjectNode) runtime.exams("detail", base)).path("exam").path("completedAt").isNull());
        ((ObjectNode) results.get(2)).put("athleteId", people[2]);
        var finished = (ObjectNode) runtime.exams("complete", complete);
        assertFalse(finished.path("exam").path("completedAt").isNull());
        assertEquals("ORANGE_8", ((ObjectNode) runtime.memberProfile("get", json.createObjectNode().put("id", people[0]))).path("beltRank").asText());
        assertEquals("WHITE", ((ObjectNode) runtime.memberProfile("get", json.createObjectNode().put("id", people[1]))).path("beltRank").asText());
        assertEquals("WHITE", ((ObjectNode) runtime.memberProfile("get", json.createObjectNode().put("id", people[2]))).path("beltRank").asText());
        assertThrows(IllegalStateException.class, () -> runtime.exams("complete", complete.deepCopy().put("revision", 6)));
        assertThrows(IllegalStateException.class, () -> runtime.exams("remove", base.deepCopy().put("revision", 6).put("athleteId", people[1])));
        var paid = runtime.exams("payment", base.deepCopy().put("revision", 6).put("athleteId", people[0]).put("examPaid", true).put("beltPaid", true));
        var archive = directory.resolve("club.kclocal"); runtime.backup(archive);
        var restored = new LocalRuntime(directory.resolve("restored")); restored.restore(archive, (String) setup.get("recoveryKey")); restored.login("sensei", "a long owner password");
        assertEquals(paid, restored.exams("detail", base));
        assertEquals("ORANGE_8", ((ObjectNode) restored.memberProfile("get", json.createObjectNode().put("id", people[0]))).path("beltRank").asText());
        runtime.lock(); assertThrows(SecurityException.class, () -> runtime.exams("list", base));
    }
}
