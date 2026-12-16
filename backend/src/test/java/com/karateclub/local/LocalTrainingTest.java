package com.karateclub.local;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;

class LocalTrainingTest {
    @TempDir Path directory;
    @Test void schedulesSnapshotRostersAndPreservesPlanAttendanceThroughRecovery() throws Exception {
        var json = new ObjectMapper();
        var runtime = new LocalRuntime(directory.resolve("source"));
        var setup = runtime.onboard("Dojo", "Sensei", "sensei", "a long owner password");
        var memberInput = json.createObjectNode().put("firstName", "Adult").put("lastName", "Member").put("dateOfBirth", "1990-01-01");
        var member = (com.fasterxml.jackson.databind.node.ObjectNode) runtime.memberProfile("save", memberInput);
        var request = json.createObjectNode().put("year", 2026).put("month", 12).put("programGroup", "SMALL_GROUP")
            .put("startTime", "19:00").put("endTime", "20:30");
        request.putArray("trainingDays").add("MONDAY");
        assertEquals(Map.of("createdSessions", 4, "skippedExistingSessions", 0), runtime.training("generate", request));
        assertEquals(Map.of("createdSessions", 0, "skippedExistingSessions", 4), runtime.training("generate", request));
        assertThrows(IllegalStateException.class, () -> runtime.training("generate", request.deepCopy().put("startTime", "19:30")));
        @SuppressWarnings("unchecked")
        var sessions = (List<LocalTraining.Session>) runtime.training("sessions", json.createObjectNode());
        var session = json.createObjectNode().put("id", sessions.get(0).id().toString());
        @SuppressWarnings("unchecked")
        var roster = (List<LocalTraining.Attendance>) runtime.training("roster", session);
        assertEquals(1, roster.size());
        assertEquals(member.path("id").asText(), roster.get(0).athleteId().toString());
        runtime.memberProfile("save", member.deepCopy().put("programGroup", "BIG_GROUP"));
        assertEquals(roster, runtime.training("roster", session));
        var record = session.deepCopy().put("athleteId", member.path("id").asText()).put("revision", 0).put("status", "PRESENT");
        var recorded = runtime.training("record", record);
        assertThrows(IllegalStateException.class, () -> runtime.training("record", record));
        var exercise = (LocalTraining.Exercise) runtime.training("create-exercise", json.createObjectNode().put("name", "Kihon").put("category", "KIHON"));
        var plan = runtime.training("add-item", session.deepCopy().put("exerciseId", exercise.id().toString()).put("revision", 0).put("durationMin", 15));
        assertThrows(IllegalStateException.class, () -> runtime.training("add-item", session.deepCopy().put("exerciseId", exercise.id().toString()).put("revision", 0)));
        Path archive = directory.resolve("club.kclocal");
        runtime.backup(archive);
        var recovered = new LocalRuntime(directory.resolve("new-laptop"));
        recovered.restore(archive, (String) setup.get("recoveryKey"));
        assertThrows(SecurityException.class, () -> recovered.training("sessions", session));
        recovered.login("sensei", "a long owner password");
        assertEquals(plan, recovered.training("plan", session));
        @SuppressWarnings("unchecked")
        var attendance = (List<LocalTraining.Attendance>) recovered.training("roster", session);
        assertEquals(recorded, attendance.get(0));
    }
}
