package com.karateclub.local;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.*;

class LocalTravelTest {
    @TempDir Path directory;
    @Test void capacityDriversRevisionAndEventFilesSurvivePortableRecovery() throws Exception {
        var json = new ObjectMapper();
        var runtime = new LocalRuntime(directory.resolve("source"));
        var setup = runtime.onboard("Dojo", "Sensei", "sensei", "a long owner password");
        String[] people = new String[3];
        for (int i = 0; i < people.length; i++) people[i] = ((ObjectNode) runtime.memberProfile("save", json.createObjectNode().put("firstName", "Adult" + i).put("lastName", "Member").put("dateOfBirth", "1990-01-01"))).path("id").asText();
        var event = (LocalTournaments.Tournament) runtime.tournaments("create", json.createObjectNode().put("name", "Cup").put("tournamentDate", LocalDate.now().plusDays(1).toString()));
        var base = json.createObjectNode().put("id", event.id().toString());
        var firstEntry = (ObjectNode) runtime.tournaments("add-entry", base.deepCopy().put("athleteId", people[0]));
        runtime.tournaments("add-entry", base.deepCopy().put("athleteId", people[1]));
        String car = UUID.randomUUID().toString();
        var vehicle = base.deepCopy().put("vehicleId", car).put("revision", 0).put("label", "Car 1").put("driverName", "Parent").put("passengerSeats", 1);
        var plan = (ObjectNode) runtime.tournaments("vehicle", vehicle);
        assertEquals(2, plan.path("people").size());
        assertThrows(IllegalStateException.class, () -> runtime.tournaments("vehicle", vehicle));
        var assignment = base.deepCopy().put("revision", 1).put("athleteId", people[0]).put("vehicleId", car);
        runtime.tournaments("assign", assignment);
        assertThrows(IllegalStateException.class, () -> runtime.tournaments("assign", assignment.deepCopy().put("revision", 2).put("athleteId", people[1])));
        assertThrows(IllegalStateException.class, () -> runtime.tournaments("assign", assignment.deepCopy().put("revision", 2).put("athleteId", people[2])));
        assertThrows(IllegalStateException.class, () -> runtime.tournaments("remove-vehicle", vehicle.deepCopy().put("revision", 2)));
        assertThrows(IllegalStateException.class, () -> runtime.tournaments("vehicle", vehicle.deepCopy().put("revision", 2).put("driverAthleteId", people[0])));
        assertThrows(IllegalArgumentException.class, () -> runtime.tournaments("vehicle", vehicle.deepCopy().put("revision", 2).put("passengerSeats", 0)));
        runtime.tournaments("vehicle", vehicle.deepCopy().put("revision", 2).put("driverAthleteId", people[1]));
        assertThrows(IllegalStateException.class, () -> runtime.tournaments("assign", assignment.deepCopy().put("revision", 3).put("athleteId", people[1])));
        var file = directory.resolve("entry.pdf"); byte[] contents = "Private event document".getBytes(java.nio.charset.StandardCharsets.UTF_8); Files.write(file, contents);
        var upload = base.deepCopy().put("tournamentId", event.id().toString()).put("title", "Event declaration").put("type", "OTHER").put("member", people[0]).put("file", file.toString());
        var document = (LocalDocuments.Document) runtime.documents("upload", upload);
        assertEquals(event.id(), document.tournamentId());
        assertThrows(IllegalStateException.class, () -> runtime.documents("upload", upload.deepCopy().put("member", people[2])));
        var general = (LocalDocuments.Document) runtime.documents("upload", upload.deepCopy().putNull("member").put("title", "Event schedule"));
        assertNull(general.athleteId());
        var archive = directory.resolve("club.kclocal"); runtime.backup(archive);
        var restored = new LocalRuntime(directory.resolve("target")); restored.restore(archive, (String) setup.get("recoveryKey")); restored.login("sensei", "a long owner password");
        assertEquals(runtime.tournaments("travel", base), restored.tournaments("travel", base));
        assertEquals(runtime.documents("list", upload), restored.documents("list", upload));
        assertEquals(2, ((List<?>) restored.documents("list", base.deepCopy().put("tournamentId", event.id().toString()))).size());
        Path download = directory.resolve("download.pdf"); restored.documents("download", base.deepCopy().put("id", document.id().toString()).put("destination", download.toString())); assertArrayEquals(contents, Files.readAllBytes(download));
        restored.documents("archive", base.deepCopy().put("id", document.id().toString()).put("revision", 0));
        assertEquals(1, ((List<?>) restored.documents("list", base.deepCopy().put("tournamentId", event.id().toString()))).size());
        runtime.tournaments("remove-entry", base.deepCopy().put("entryId", firstEntry.path("id").asText()));
        runtime.tournaments("add-entry", base.deepCopy().put("athleteId", people[0]));
        assertTrue(((ObjectNode) runtime.tournaments("travel", base)).path("assignments").isEmpty());
        runtime.tournaments("remove-vehicle", vehicle.deepCopy().put("revision", 4));
        assertTrue(((ObjectNode) runtime.tournaments("travel", base)).path("vehicles").isEmpty());
        runtime.lock(); assertThrows(SecurityException.class, () -> runtime.tournaments("travel", base));
    }
}
