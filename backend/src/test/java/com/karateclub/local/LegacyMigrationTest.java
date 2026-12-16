package com.karateclub.local;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.*;
import java.util.*;
import java.io.*;
import java.security.MessageDigest;
import static org.junit.jupiter.api.Assertions.*;

class LegacyMigrationTest {
    @TempDir Path directory;
    private final ObjectMapper json=new ObjectMapper();
    private static final String NOW="2026-12-05T12:00:00Z";
    private final String owner=id(),club=id(),coach=id(),member=id(),event=id(),exam=id(),camp=id(),room=id(),car=id(),session=id(),exercise=id(),document=id(),revision=id(),pdf=id(),photo=id();
    private final Map<String,List<ObjectNode>> tables=new LinkedHashMap<>();
    private final Map<String,byte[]> files=new HashMap<>();
    private static String id(){return UUID.randomUUID().toString();}
    private ObjectNode row(Object... pairs){var r=json.createObjectNode();for(int i=0;i<pairs.length;i+=2){String key=(String)pairs[i];Object v=pairs[i+1];if(v==null)r.putNull(key);else if(v instanceof Boolean b)r.put(key,b);else if(v instanceof Number n)r.put(key,n.longValue());else r.put(key,v.toString());}return r;}
    private void add(String table,ObjectNode... rows){tables.put(table,new ArrayList<>(List.of(rows)));}
    private LegacySnapshot fixture()throws Exception{
        add("club",row("id",club,"name","Legacy Dojo"));
        add("_public_app_user",row("id",owner,"status","ACTIVE"));
        add("coach_profile",row("id",coach,"user_id",owner,"club_id",club,"active",true,"full_name","Sensei"));
        add("athletes",row("id",member,"club_id",club,"first_name","Мария","middle_name","Иванова","last_name","Петрова","birth_date","1990-01-01","program_group","SMALL_GROUP","status","ACTIVE","joined_date","2020-01-01","created_at",NOW,"updated_at",NOW,"belt_rank_current","ORANGE_8","revision",7,"email","member@example.invalid"));
        add("guardian",row("id",id(),"athlete_id",member,"full_name","Родител","relation","MOTHER","is_primary_contact",true,"revision",3));
        add("payments",row("id",id(),"athlete_id",member,"pay_month","2026-12","paid",true,"paid_at",NOW,"recorded_by_user_id",owner,"created_at",NOW));
        add("exercise",row("id",exercise,"club_id",club,"name","Kihon","category","KIHON","description","Legacy plan","created_at",NOW));
        add("training_details",row("club_event_id",session,"club_id",club,"program_group","SMALL_GROUP","event_date","2026-12-01","start_time","17:00:00","end_time","18:00:00","location","Dojo","status","COMPLETED","revision",2,"created_at",NOW));
        add("training_attendance",row("session_event_id",session,"athlete_id",member,"attendance_status","PRESENT","recorded_by_user_id",owner,"revision",2));
        add("training_item",row("id",id(),"training_details_id",session,"exercise_id",exercise,"sequence_order",1,"duration_min",10,"notes","Plan notes"));
        add("tournament_details",row("club_event_id",event,"club_id",club,"title","Legacy Cup","event_date","2026-12-02","status","COMPLETED","location","Dojo","created_at",NOW));
        add("tournament_result",row("id",id(),"tournament_details_id",event,"athlete_id",member,"age_category","SENIOR","discipline","KATA","attended",true,"placement","1","notes_before","Preparation","created_at",NOW));
        add("belt_exam",row("id",exam,"club_id",club,"title","Legacy Exam","exam_date","2026-12-05","location","Dojo","completed_at",NOW,"completed_by_user_id",owner,"revision",4));
        add("belt_exam_price",row("exam_id",exam,"target_rank","ORANGE_8","exam_fee",20,"belt_price",10));
        add("belt_exam_participant",row("exam_id",exam,"athlete_id",member,"target_rank","ORANGE_8","rank_before_exam",null,"exam_paid",true,"belt_paid",false,"outcome","PASSED"));
        add("athlete_belt_history",row("id",id(),"athlete_id",member,"belt_rank","ORANGE_8","exam_date","2026-12-05","passed",true,"belt_exam_id",exam));
        add("camp",row("id",camp,"club_id",club,"title","Legacy Camp","start_date","2026-12-01","end_date","2026-12-07","location","Dojo","camp_fee",100,"exam_id",exam,"revision",6));
        add("camp_room",row("camp_id",camp,"room_id",room,"name","Room 1","capacity",2));
        add("camp_participant",row("camp_id",camp,"athlete_id",member,"room_id",room,"fee_amount",100,"fee_paid",true,"notes","Contact parent"));
        add("camp_vehicle",row("event_id",camp,"vehicle_id",car,"label","Car 1","driver_name","Parent","passenger_seats",2));
        add("camp_passenger",row("event_id",camp,"athlete_id",member,"vehicle_id",car));
        files.put(pdf,"Original private document".getBytes(java.nio.charset.StandardCharsets.UTF_8));
        var image=new java.awt.image.BufferedImage(2,2,java.awt.image.BufferedImage.TYPE_INT_RGB);var output=new ByteArrayOutputStream();assertTrue(javax.imageio.ImageIO.write(image,"png",output));files.put(photo,output.toByteArray());
        var stored=new ArrayList<ObjectNode>();for(var file:files.entrySet())stored.add(row("id",file.getKey(),"bucket","originals","object_key",file.getKey(),"original_filename",file.getKey()+".file","byte_count",file.getValue().length,"availability","AVAILABLE","sha256",HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(file.getValue()))));tables.put("stored_file",stored);
        add("documents",row("id",document,"athlete_id",member,"current_revision_id",revision,"title","Original declaration","document_type","OTHER","category","OTHER","revision",2,"created_at",NOW,"camp_id",camp));
        add("document_revision",row("id",revision,"document_id",document,"stored_file_id",pdf,"revision_number",1));
        String portrait=id(),album=id();
        add("media_item",row("id",portrait,"stored_file_id",photo,"media_kind","PHOTO","title","Portrait","created_at",NOW),row("id",album,"stored_file_id",photo,"media_kind","PHOTO","title","Cup photo","created_at",NOW));
        add("media_link",row("media_item_id",portrait,"subject_type","ATHLETE","subject_id",member),row("media_item_id",album,"subject_type","EVENT","subject_id",event));
        add("audit_entry",row("id",id(),"actor_user_id",owner,"action","Legacy action"));
        return new LegacySnapshot("legacy_dojo",tables);
    }
    private ObjectNode input(){return row("ownerId",owner,"coachId",coach,"username","sensei","password","a new local owner password");}
    @Test void snapshotParsingPreservesExactDecimalValues() throws Exception {
        var parsed=LegacySnapshot.decode("{\"amount\":0.12345678901234567890123}");
        assertEquals(new java.math.BigDecimal("0.12345678901234567890123"),parsed.path("amount").decimalValue());
    }
    @Test void allCoreRelationsOriginalIdsAndFileBytesSurviveConversionAndRecovery()throws Exception{
        var source=fixture();String before=json.writeValueAsString(source.tables());Path archive=directory.resolve("converted.kclocal");
        var exported=LegacyMigration.convert(source,metadata->new ByteArrayInputStream(files.get(metadata.path("id").asText())),input(),archive);
        assertEquals(before,json.writeValueAsString(source.tables()));
        var runtime=new LocalRuntime(directory.resolve("restored"));runtime.restore(archive,(String)exported.get("recoveryKey"));var profile=runtime.login("sensei","a new local owner password");
        assertEquals(owner,profile.get("userId"));assertEquals(club,profile.get("clubId"));assertEquals(coach,profile.get("coachId"));
        var person=(ObjectNode)runtime.memberProfile("get",row("id",member));assertEquals("Мария",person.path("firstName").asText());assertEquals(7,person.path("revision").asInt());assertEquals("ORANGE_8",person.path("beltRank").asText());
        assertEquals(1,((List<?>)runtime.memberProfile("guardians",row("id",member))).size());
        var payment=(LocalPayments.Payment)((List<?>)runtime.payments("history",row("member",member))).get(0);assertTrue(payment.paid());
        var documents=(List<?>)runtime.documents("list",row("campId",camp));assertEquals(document,((LocalDocuments.Document)documents.get(0)).id().toString());
        Path file=directory.resolve("download");runtime.documents("download",row("id",document,"destination",file));assertArrayEquals(files.get(pdf),Files.readAllBytes(file));
        assertTrue(runtime.memberPhoto(UUID.fromString(member)).length>0);
        var travel=(ObjectNode)runtime.camps("travel",row("id",camp));assertEquals(car,travel.path("assignments").path(member).asText());
        var campData=(ObjectNode)runtime.camps("detail",row("id",camp));assertEquals(room,campData.path("participants").get(0).path("roomId").asText());assertEquals(exam,campData.path("camp").path("examId").asText());
        var examData=(ObjectNode)runtime.exams("detail",row("id",exam));assertTrue(examData.path("participants").get(0).path("rankBeforeExam").isNull());assertEquals("PASSED",examData.path("participants").get(0).path("outcome").asText());
        assertEquals(1,((List<?>)runtime.tournaments("photos",row("id",event))).size());
        var entry=(ObjectNode)((List<?>)runtime.tournaments("entries",row("id",event))).get(0);
        var updated=(ObjectNode)runtime.tournaments("update-entry",row("id",event,"entryId",entry.path("id").asText(),"revision",entry.path("revision").asLong(),"notesDuring","New note"));assertEquals("KATA",updated.path("discipline").asText());assertEquals("Preparation",updated.path("notesBefore").asText());
        var keys=LocalKeyVault.recover(directory.resolve("restored/keys.vault"),(String)exported.get("recoveryKey"));var database=new LocalDatabase(directory.resolve("restored/db"),keys.databasePassword(),keys.databaseFileKey());
        try(var connection=database.connect();var query=connection.createStatement();var rows=query.executeQuery("SELECT COUNT(*) FROM legacy_record")){rows.next();assertEquals(tables.values().stream().mapToInt(List::size).sum(),rows.getInt(1));}
    }
    @Test void missingCorruptOrUnsupportedDataNeverProducesAPartialArchive()throws Exception{
        var source=fixture();Path archive=directory.resolve("bad.kclocal");
        assertThrows(IOException.class,()->LegacyMigration.convert(source,metadata->new ByteArrayInputStream(new byte[]{1}),input(),archive));assertFalse(Files.exists(archive));
        add("unknown_future_table",row("id",id()));
        assertThrows(IllegalStateException.class,()->LegacyMigration.convert(source,metadata->new ByteArrayInputStream(files.get(metadata.path("id").asText())),input(),archive));assertFalse(Files.exists(archive));
        Files.writeString(archive,"Existing backup");assertThrows(IOException.class,()->LegacyMigration.convert(source,metadata->null,input(),archive));assertEquals("Existing backup",Files.readString(archive));
        try(var paths=Files.list(directory)){assertEquals(1,paths.count());}
    }
    @Test void orphanedCoachRequiresExplicitSelectionAndReportsTheIdentityRebinding()throws Exception{
        var source=fixture();String previous=id();tables.get("coach_profile").get(0).put("user_id",previous);
        var implicit=input();implicit.remove("coachId");
        assertThrows(IllegalStateException.class,()->LegacyMigration.convert(source,metadata->null,implicit,directory.resolve("implicit.kclocal")));
        var result=LegacyMigration.convert(source,metadata->new ByteArrayInputStream(files.get(metadata.path("id").asText())),input(),directory.resolve("explicit.kclocal"));
        var report=(Map<?,?>)result.get("report");assertEquals(true,report.get("coachIdentityRebound"));assertEquals(previous,report.get("sourceCoachUserId"));assertEquals(owner,report.get("userId"));assertEquals(previous,tables.get("coach_profile").get(0).path("user_id").asText());
    }
    @Test void missingPrimaryMayUseOnlyAChecksumVerifiedBackup() throws Exception {
        var source=fixture();
        for(var file:tables.get("stored_file"))file.put("backup_bucket","backup").put("backup_object_key",file.path("object_key").asText());
        Path archive=directory.resolve("fallback.kclocal");
        LegacyMigration.convert(source,metadata->{if(metadata.path("bucket").asText().equals("originals"))throw new IOException("Primary missing");return new ByteArrayInputStream(files.get(metadata.path("id").asText()));},input(),archive);
        assertTrue(Files.size(archive)>0);
        tables.get("stored_file").get(0).putNull("sha256");
        assertThrows(IOException.class,()->LegacyMigration.convert(source,metadata->{throw new IOException("Primary missing");},input(),directory.resolve("unverified.kclocal")));
        assertFalse(Files.exists(directory.resolve("unverified.kclocal")));
    }
}
