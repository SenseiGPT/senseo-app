package com.karateclub.local;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.ArrayList;
import java.util.UUID;

final class LocalTravel {
    private static final ObjectMapper JSON = new ObjectMapper();
    private final LocalDatabase database;
    private final UUID club;
    private final String table, participants, eventColumn;
    LocalTravel(LocalDatabase database, UUID club) { this(database, club, false); }
    LocalTravel(LocalDatabase database, UUID club, boolean camp) {
        this.database = database; this.club = club;
        table = camp ? "camp" : "tournament";
        participants = camp ? "camp_participant" : "tournament_entry";
        eventColumn = camp ? "camp_id" : "tournament_id";
    }

    ObjectNode execute(String operation, JsonNode input) throws Exception {
        UUID event = UUID.fromString(input.path("id").asText());
        var plan = read(event);
        if (operation.equals("travel")) return plan;
        long revision = input.path("revision").asLong(-1);
        if (revision != plan.path("revision").asLong()) throw new IllegalStateException("Travel plan was changed");
        var vehicles = (ObjectNode) plan.path("vehicles");
        var assignments = (ObjectNode) plan.path("assignments");
        if (operation.equals("vehicle")) {
            String id = uuid(input, "vehicleId");
            var vehicle = JSON.createObjectNode();
            for (String field : new String[]{"label", "driverName", "driverPhone", "departure", "notes"}) {
                String value = input.path(field).asText("").strip();
                int limit = field.equals("notes") ? 2000 : field.equals("label") ? 100 : field.equals("driverPhone") ? 60 : 255;
                if (value.length() > limit || ((field.equals("label") || field.equals("driverName")) && value.isBlank())) throw new IllegalArgumentException("Invalid vehicle details");
                vehicle.put(field, value);
            }
            var seats = input.path("passengerSeats");
            if (!seats.isIntegralNumber() || !seats.canConvertToInt() || seats.intValue() < 1 || seats.intValue() > 100) throw new IllegalArgumentException("Invalid passenger capacity");
            vehicle.put("passengerSeats", seats.intValue());
            if (input.hasNonNull("driverAthleteId") && !input.path("driverAthleteId").asText().isBlank()) {
                String driver = uuid(input, "driverAthleteId");
                if (new LocalMembers(database, club).get(UUID.fromString(driver)).status() != com.karateclub.local.model.AthleteStatus.ACTIVE) throw new IllegalStateException("Driver is inactive");
                if (assignments.has(driver)) throw new IllegalStateException("Driver is already a passenger");
                var existing = vehicles.fields();
                while (existing.hasNext()) {
                    var row = existing.next();
                    if (!row.getKey().equals(id) && row.getValue().path("driverAthleteId").asText().equals(driver)) throw new IllegalStateException("Driver already has a vehicle");
                }
                vehicle.put("driverAthleteId", driver);
            } else vehicle.putNull("driverAthleteId");
            if (passengers(assignments, id) > seats.intValue()) throw new IllegalStateException("Release passengers before reducing capacity");
            vehicles.set(id, vehicle);
        } else if (operation.equals("assign")) {
            String member = uuid(input, "athleteId");
            boolean participant = false;
            for (var person : plan.path("people")) if (person.path("athleteId").asText().equals(member)) participant = true;
            if (!participant) throw new IllegalStateException("Passenger is not a participant");
            if (input.hasNonNull("vehicleId")) {
                String vehicle = uuid(input, "vehicleId");
                if (!vehicles.has(vehicle)) throw new IllegalStateException("Vehicle unavailable");
                for (var car : vehicles) if (car.path("driverAthleteId").asText().equals(member)) throw new IllegalStateException("Driver cannot be a passenger");
                assignments.remove(member);
                if (passengers(assignments, vehicle) >= vehicles.path(vehicle).path("passengerSeats").asInt()) throw new IllegalStateException("Vehicle is full");
                assignments.put(member, vehicle);
            } else assignments.remove(member);
        } else if (operation.equals("remove-vehicle")) {
            String id = uuid(input, "vehicleId");
            if (!vehicles.has(id)) throw new IllegalStateException("Vehicle unavailable");
            if (passengers(assignments, id) > 0) throw new IllegalStateException("Release passengers before removing vehicle");
            vehicles.remove(id);
        } else throw new IllegalArgumentException("Unknown travel operation");
        var stored = JSON.createObjectNode(); stored.set("vehicles", vehicles); stored.set("assignments", assignments);
        try (var connection = database.connect(); var query = connection.prepareStatement("UPDATE " + table + " SET travel_data=?,travel_revision=travel_revision+1 WHERE id=? AND club_id=? AND travel_revision=?")) {
            query.setString(1, stored.toString()); query.setObject(2, event); query.setObject(3, club); query.setLong(4, revision);
            if (query.executeUpdate() != 1) throw new IllegalStateException("Travel plan was changed");
        }
        return read(event);
    }

    private ObjectNode read(UUID event) throws Exception {
        try (var connection = database.connect(); var query = connection.prepareStatement("SELECT travel_data,travel_revision FROM " + table + " WHERE id=? AND club_id=?")) {
            query.setObject(1, event); query.setObject(2, club);
            ObjectNode plan;
            try (var rows = query.executeQuery()) {
                if (!rows.next()) throw new IllegalStateException("Tournament unavailable");
                plan = JSON.readValue(rows.getString(1), ObjectNode.class).put("revision", rows.getLong(2));
            }
            var people = plan.putArray("people");
            var ids = new ArrayList<String>();
            try (var members = connection.prepareStatement("SELECT a.id,a.first_name,a.middle_name,a.last_name FROM " + participants + " e JOIN athletes a ON a.id=e.athlete_id WHERE e." + eventColumn + "=? ORDER BY a.last_name,a.first_name,a.id")) {
                members.setObject(1, event);
                try (var rows = members.executeQuery()) { while (rows.next()) {
                    String id = rows.getObject(1).toString(); ids.add(id);
                    String middle = rows.getString(3);
                    people.addObject().put("athleteId", id).put("name", rows.getString(2) + " " + (middle == null || middle.isBlank() ? "" : middle + " ") + rows.getString(4));
                } }
            }
            var assignments = (ObjectNode) plan.path("assignments");
            var names = new ArrayList<String>(); assignments.fieldNames().forEachRemaining(names::add);
            for (String id : names) if (!ids.contains(id)) assignments.remove(id);
            return plan;
        }
    }
    private static long passengers(ObjectNode assignments, String vehicle) {
        long count = 0;
        for (var value : assignments) if (value.asText().equals(vehicle)) count++;
        return count;
    }
    private static String uuid(JsonNode input, String field) { return UUID.fromString(input.path(field).asText()).toString(); }
}
