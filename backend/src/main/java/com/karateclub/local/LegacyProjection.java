package com.karateclub.local;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.Connection;
import java.util.*;

/** Projects the supported UI model; every original row is also kept in legacy_record. */
final class LegacyProjection {
    private static final ObjectMapper JSON = new ObjectMapper();
    private final LegacySnapshot source;
    private final Connection target;
    private final Map<String, UUID> files;
    private final LocalFiles storage;
    private final Set<String> known = new HashSet<>();
    LegacyProjection(LegacySnapshot source, Connection target, Map<String, UUID> files, LocalFiles storage) {
        this.source = source; this.target = target; this.files = files; this.storage = storage;
    }
    List<String> apply() throws Exception {
        known.addAll(List.of("club", "coach_profile", "_public_app_user", "_schema_columns", "_schema_constraints", "_schema_key_columns", "_schema_references", "stored_file", "document_revision", "document_link", "media_link"));
        for (var table : source.tables().entrySet()) {
            long ordinal = 0;
            for (var row : table.getValue()) put("legacy_record", "source_table", table.getKey(), "row_number", ++ordinal, "row_data", row.toString());
        }
        for (var row : rows("athletes")) {
            if (present(row, "archived_at")) throw new IllegalStateException("Archived member projection needs explicit support");
            var profile = JSON.createObjectNode();
            String[][] fields = {{"phone","phone"},{"email","email"},{"address","address"},{"gender","gender"},{"beltRank","belt_rank_current"},{"emergencyContactName","emergency_contact_name"},{"emergencyContactPhone","emergency_contact_phone"},{"generalNotes","general_notes"}};
            for (var field : fields) if (present(row, field[1])) profile.set(field[0], row.get(field[1]));
            put("athletes", "id", value(row,"id"), "club_id", value(row,"club_id"), "first_name", value(row,"first_name"), "middle_name", value(row,"middle_name"), "last_name", value(row,"last_name"), "birth_date", value(row,"birth_date"), "program_group", value(row,"program_group"), "status", value(row,"status"), "joined_date", value(row,"joined_date"), "revision", revision(row), "personal_id", value(row,"personal_id"), "profile_data", profile.toString(), "created_at", value(row,"created_at"), "updated_at", value(row,"updated_at"));
        }
        for (var row : rows("guardian")) {
            if (present(row,"archived_at")) throw new IllegalStateException("Archived guardian projection needs explicit support");
            put("guardian", "id",value(row,"id"), "athlete_id",value(row,"athlete_id"), "full_name",value(row,"full_name"), "relation",value(row,"relation"), "phone",value(row,"phone"), "email",value(row,"email"), "primary_contact",row.path("is_primary_contact").asBoolean(), "revision",revision(row));
        }
        for (var row : rows("payments")) {
            if (present(row,"archived_at")) throw new IllegalStateException("Archived payment projection needs explicit support");
            put("payments", "id",value(row,"id"), "athlete_id",value(row,"athlete_id"), "pay_month",value(row,"pay_month"), "paid",row.path("paid").asBoolean(), "paid_at",value(row,"paid_at"), "recorded_by_user_id",user(row,"recorded_by_user_id"), "created_at",value(row,"created_at"));
        }
        for (var row : rows("exercise")) put("exercise", "id",value(row,"id"), "club_id",value(row,"club_id"), "name",value(row,"name"), "category",value(row,"category"), "description",value(row,"description"), "created_at",value(row,"created_at"));
        for (var row : rows("training_details")) {
            activeEvent(row);
            put("training_session", "id",value(row,"club_event_id"), "club_id",value(row,"club_id"), "program_group",value(row,"program_group"), "event_date",value(row,"event_date"), "start_time",value(row,"start_time"), "end_time",value(row,"end_time"), "location",value(row,"location"), "revision",revision(row), "created_at",value(row,"created_at"));
        }
        for (var row : rows("training_attendance")) {
            if (present(row,"archived_at")) throw new IllegalStateException("Archived attendance projection needs explicit support");
            put("training_attendance", "session_id",value(row,"session_event_id"), "athlete_id",value(row,"athlete_id"), "attendance_status",value(row,"attendance_status"), "recorded_by_user_id",user(row,"recorded_by_user_id"), "revision",revision(row));
        }
        for (var row : rows("training_item")) put("training_item", "id",value(row,"id"), "session_id",value(row,"training_details_id"), "exercise_id",value(row,"exercise_id"), "duration_min",value(row,"duration_min"), "notes",value(row,"notes"), "sequence_order",value(row,"sequence_order"));
        for (var row : rows("tournament_details")) {
            activeEvent(row);
            put("tournament", "id",value(row,"club_event_id"), "club_id",value(row,"club_id"), "name",value(row,"title"), "event_date",value(row,"event_date"), "location",value(row,"location"), "tournament_type","LOCAL", "organizer",value(row,"federation"), "preparation_notes",value(row,"description"), "created_at",value(row,"created_at"));
        }
        if (!rows("tournament_entry").isEmpty() && !rows("tournament_result").isEmpty()) throw new IllegalStateException("Mixed tournament entry models need review");
        for (var row : source.rows("tournament_result")) {
            var data = JSON.createObjectNode();
            for (String field : List.of("weight_category","age_category","placement","notes_before","notes_during","notes_after","discipline")) {
                String[] words = field.split("_"); String name = words[0]; for (int i=1;i<words.length;i++) name += Character.toUpperCase(words[i].charAt(0))+words[i].substring(1);
                if (present(row,field)) data.set(name,row.get(field));
            }
            data.put("attended", row.path("attended").asBoolean());
            put("tournament_entry", "id",value(row,"id"), "tournament_id",value(row,"tournament_details_id"), "athlete_id",value(row,"athlete_id"), "entry_data",data.toString(), "revision",revision(row), "created_at",value(row,"created_at"));
        }
        for (var row : source.rows("tournament_entry")) {
            if (present(row,"archived_at")) throw new IllegalStateException("Archived entry projection needs explicit support");
            var data = JSON.createObjectNode().put("attended", !row.path("participation_outcome").asText().equals("REGISTERED"));
            data.set("discipline",row.path("discipline")); data.set("ageCategory",row.path("age_group")); data.set("weightCategory",row.path("weight_class")); data.set("placement",row.path("final_placement")); data.set("notesBefore",row.path("notes"));
            put("tournament_entry", "id",value(row,"id"), "tournament_id",value(row,"tournament_event_id"), "athlete_id",value(row,"athlete_id"), "entry_data",data.toString(), "revision",revision(row), "created_at",value(row,"created_at"));
        }
        for (var exam : rows("belt_exam")) {
            if (present(exam,"archived_at")) throw new IllegalStateException("Archived exam projection needs explicit support");
            String id = exam.path("id").asText(); var data = JSON.createObjectNode(); var prices = data.putObject("prices"); var participants = data.putObject("participants");
            for (var price : source.rows("belt_exam_price")) if (price.path("exam_id").asText().equals(id)) prices.set(price.path("target_rank").asText(), JSON.createObjectNode().setAll(Map.of("examFee",price.path("exam_fee"),"beltPrice",price.path("belt_price"))));
            for (var person : source.rows("belt_exam_participant")) if (person.path("exam_id").asText().equals(id)) {
                var entry = JSON.createObjectNode().setAll(Map.of("targetRank",person.path("target_rank"),"rankBeforeExam",person.path("rank_before_exam"),"examPaid",person.path("exam_paid"),"beltPaid",person.path("belt_paid"),"outcome",person.path("outcome")));
                participants.set(person.path("athlete_id").asText(), entry);
            }
            put("belt_exam", "id",id, "club_id",value(exam,"club_id"), "title",value(exam,"title"), "exam_date",value(exam,"exam_date"), "location",value(exam,"location"), "exam_data",data.toString(), "revision",revision(exam), "completed_at",value(exam,"completed_at"), "completed_by",user(exam,"completed_by_user_id"));
        }
        known.addAll(List.of("belt_exam_price","belt_exam_participant","tournament_entry","tournament_result"));
        for (var row : source.rows("belt_exam_participant")) if (present(row,"outcome")) put("belt_exam_result", "exam_id",value(row,"exam_id"), "athlete_id",value(row,"athlete_id"), "rank_before",value(row,"rank_before_exam"), "target_rank",value(row,"target_rank"), "outcome",value(row,"outcome"));
        for (var row : rows("camp")) {
            if (present(row,"archived_at")) throw new IllegalStateException("Archived camp projection needs explicit support");
            put("camp", "id",value(row,"id"), "club_id",value(row,"club_id"), "title",value(row,"title"), "start_date",value(row,"start_date"), "end_date",value(row,"end_date"), "location",value(row,"location"), "camp_fee",value(row,"camp_fee"), "exam_id",value(row,"exam_id"), "revision",revision(row));
        }
        for (var row : rows("camp_room")) put("camp_room", "id",value(row,"room_id"), "camp_id",value(row,"camp_id"), "name",value(row,"name"), "capacity",value(row,"capacity"), "notes",value(row,"notes"));
        for (var row : rows("camp_participant")) put("camp_participant", "camp_id",value(row,"camp_id"), "athlete_id",value(row,"athlete_id"), "fee_amount",value(row,"fee_amount"), "fee_paid",row.path("fee_paid").asBoolean(), "room_id",value(row,"room_id"), "notes",value(row,"notes"));
        travel("camp"); travel("tournament"); documents(); media();
        var archiveOnly = new ArrayList<String>();
        for (var table : source.tables().entrySet()) if (!known.contains(table.getKey()) && !table.getValue().isEmpty()) archiveOnly.add(table.getKey());
        return archiveOnly;
    }
    private void travel(String scope) throws Exception {
        var events = new HashMap<String, ObjectNode>();
        for (var row : rows(scope+"_vehicle")) {
            var plan = events.computeIfAbsent(row.path("event_id").asText(), ignored -> { var p=JSON.createObjectNode(); p.putObject("vehicles"); p.putObject("assignments"); return p; });
            var car = JSON.createObjectNode();
            for (String field : List.of("label","driver_name","driver_phone","passenger_seats","departure","notes","driver_athlete_id")) {
                String[] words=field.split("_"); String name=words[0]; for(int i=1;i<words.length;i++) name+=Character.toUpperCase(words[i].charAt(0))+words[i].substring(1); car.set(name,row.path(field));
            }
            ((ObjectNode)plan.path("vehicles")).set(row.path("vehicle_id").asText(),car);
        }
        for (var row : rows(scope+"_passenger")) {
            var plan=events.get(row.path("event_id").asText());
            if(plan==null || !plan.path("vehicles").has(row.path("vehicle_id").asText())) throw new IllegalStateException("Travel reference unavailable");
            ((ObjectNode)plan.path("assignments")).set(row.path("athlete_id").asText(),row.path("vehicle_id"));
        }
        for(var event:events.entrySet()) try(var query=target.prepareStatement("UPDATE "+scope+" SET travel_data=? WHERE id=?")) { query.setString(1,event.getValue().toString()); query.setObject(2,UUID.fromString(event.getKey())); if(query.executeUpdate()!=1)throw new IllegalStateException("Travel event unavailable"); }
    }
    private void documents() throws Exception {
        Set<UUID> used = new HashSet<>();
        for(var row:rows("documents")) {
            var revision = source.rows("document_revision").stream().filter(r -> r.path("id").asText().equals(row.path("current_revision_id").asText())).findFirst().orElseThrow(() -> new IllegalStateException("Document revision unavailable"));
            String sourceId=revision.path("stored_file_id").asText(); UUID object=files.get(sourceId); if(object==null)throw new IllegalStateException("Document bytes unavailable");
            if(!used.add(object))try(var input=storage.open(object)){object=storage.write(input);}
            var file=source.rows("stored_file").stream().filter(r->r.path("id").asText().equals(sourceId)).findFirst().orElseThrow();
            put("documents", "id",value(row,"id"), "athlete_id",value(row,"athlete_id"), "object_id",object, "title",value(row,"title"), "document_type",value(row,"document_type"), "category",value(row,"category"), "file_name",value(file,"original_filename"), "file_size",value(file,"byte_count"), "expires_at",value(row,"expires_at"), "note",value(row,"note"), "archived",present(row,"archived_at"), "revision",revision(row), "uploaded_at",value(row,"created_at"), "camp_id",value(row,"camp_id"), "tournament_id",value(row,"tournament_id"));
        }
    }
    private void media() throws Exception {
        var photos = rows("media_item"); var latest = new HashMap<String,ObjectNode>();
        for(var photo:photos) {
            if(!photo.path("media_kind").asText().equals("PHOTO")) throw new IllegalStateException("Video migration needs explicit support");
            if(present(photo,"archived_at"))continue;
            for(var link:source.rows("media_link"))if(link.path("media_item_id").asText().equals(photo.path("id").asText())) {
                String type=link.path("subject_type").asText(), subject=link.path("subject_id").asText();
                if(type.equals("ATHLETE")) {
                    var previous=latest.get(subject);
                    if(previous==null || photo.path("created_at").asText().compareTo(previous.path("created_at").asText())>0)latest.put(subject,photo);
                }else if(type.equals("EVENT")) {
                    UUID object=files.get(photo.path("stored_file_id").asText()); if(object==null)throw new IllegalStateException("Photo bytes unavailable");
                    byte[] image; try(var input=storage.open(object)){image=input.readNBytes(16*1024*1024+1);}
                    if(image.length>16*1024*1024)throw new IllegalStateException("Photo exceeds local limit");
                    UUID preview=storage.write(new java.io.ByteArrayInputStream(LocalMemberPhotos.thumbnail(image)));
                    String mime=image[0]==(byte)0x89?"image/png":"image/jpeg";
                    put("tournament_photo", "id",value(photo,"id"), "tournament_id",subject, "object_id",object, "thumbnail_id",preview, "title",value(photo,"title"), "content_type",mime, "created_at",value(photo,"created_at"));
                }else throw new IllegalStateException("Photo subject needs explicit support");
            }
        }
        for(var row:source.rows("athletes")) {
            var media=latest.get(row.path("id").asText());
            String reference=media!=null?media.path("stored_file_id").asText():row.path("photo_file_id").asText("");
            if(reference.isBlank())continue;
            UUID original=files.get(reference);if(original==null)throw new IllegalStateException("Member photo unavailable");
            byte[] bytes;try(var stream=storage.open(original)){bytes=stream.readNBytes(16*1024*1024+1);} if(bytes.length>16*1024*1024)throw new IllegalStateException("Photo exceeds local limit");
            UUID thumbnail=storage.write(new java.io.ByteArrayInputStream(LocalMemberPhotos.thumbnail(bytes)));
            try(var update=target.prepareStatement("UPDATE athletes SET photo_file_id=? WHERE id=?")){update.setObject(1,thumbnail);update.setObject(2,UUID.fromString(row.path("id").asText()));update.executeUpdate();}
        }
    }
    private List<ObjectNode> rows(String name){known.add(name);return source.rows(name);}
    private Object user(JsonNode row,String field){return present(row,field)?value(row,field):null;}
    private static void activeEvent(JsonNode row){if(present(row,"archived_at") || (!row.path("status").asText("SCHEDULED").equals("SCHEDULED") && !row.path("status").asText().equals("COMPLETED")))throw new IllegalStateException("Event state needs explicit projection");}
    private static boolean present(JsonNode row,String field){return row.hasNonNull(field);}
    private static long revision(JsonNode row){return row.path("revision").asLong(0);}
    private static Object value(JsonNode row,String field){var value=row.path(field);if(value.isMissingNode()||value.isNull())return null;if(value.isBoolean())return value.booleanValue();if(value.isIntegralNumber())return value.longValue();if(value.isNumber())return value.decimalValue();return value.asText();}
    private void put(String table,Object... pairs)throws Exception{
        var columns=new ArrayList<String>();for(int i=0;i<pairs.length;i+=2)columns.add((String)pairs[i]);
        String sql="INSERT INTO "+table+"("+String.join(",",columns)+") VALUES ("+String.join(",",Collections.nCopies(columns.size(),"?"))+")";
        try(var query=target.prepareStatement(sql)){for(int i=1;i<pairs.length;i+=2)query.setObject((i+1)/2,pairs[i]);query.executeUpdate();}
        catch(java.sql.SQLException failure){System.err.println("Migration projection: "+table+" SQL state "+failure.getSQLState());throw failure;}
    }
}
