package com.karateclub.local;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.minio.GetObjectArgs;
import io.minio.MinioClient;
import java.io.*;
import java.nio.file.*;
import java.security.MessageDigest;
import java.sql.DriverManager;
import java.util.*;

/** Read-only source conversion into a new encrypted, independently recoverable archive. */
final class LegacyMigration {
    @FunctionalInterface interface ObjectsSource { InputStream open(JsonNode metadata) throws Exception; }
    private static final Set<String> ARCHIVE_ONLY = Set.of("audit_entry", "athlete_belt_history", "athlete_group_change_audit");
    static Map<String,Object> export(JsonNode input) throws Exception {
        String url = setting(input,"jdbcUrl","SPRING_DATASOURCE_URL");
        if (!url.startsWith("jdbc:postgresql:")) throw new IllegalArgumentException("A PostgreSQL source is required");
        var properties = new Properties();
        properties.setProperty("user",setting(input,"dbUsername","DB_USERNAME"));
        properties.setProperty("password",setting(input,"dbPassword","DB_PASSWORD"));
        properties.setProperty("readOnlyMode","always");
        LegacySnapshot snapshot;
        try(var connection=DriverManager.getConnection(url,properties)){snapshot=LegacySnapshot.read(connection,input.path("schema").asText());}
        MinioClient[] client={null};
        ObjectsSource objects=metadata->{
            if(client[0]==null)client[0]=MinioClient.builder().endpoint(setting(input,"minioEndpoint","MINIO_ENDPOINT"))
                .credentials(setting(input,"minioAccessKey","MINIO_ACCESS_KEY"),setting(input,"minioSecretKey","MINIO_SECRET_KEY")).build();
            var args=GetObjectArgs.builder().bucket(metadata.path("bucket").asText()).object(metadata.path("object_key").asText());
            if(metadata.hasNonNull("object_version")&&!metadata.path("object_version").asText().isBlank())args.versionId(metadata.path("object_version").asText());
            return client[0].getObject(args.build());
        };
        return convert(snapshot, objects, input, Path.of(input.path("destination").asText()));
    }
    static Map<String,Object> convert(LegacySnapshot source, ObjectsSource objects, JsonNode input, Path destination) throws Exception {
        if(!destination.isAbsolute()||Files.exists(destination,LinkOption.NOFOLLOW_LINKS))throw new IOException("Choose a new absolute archive destination");
        if(source.rows("club").size()!=1)throw new IllegalStateException("Select a source containing exactly one club");
        var club=source.rows("club").get(0); UUID clubId=UUID.fromString(club.path("id").asText()), owner=UUID.fromString(input.path("ownerId").asText());
        var user=source.rows("_public_app_user").stream().filter(row->row.path("id").asText().equals(owner.toString())&&row.path("status").asText().equals("ACTIVE")).findFirst().orElseThrow(()->new IllegalStateException("Choose an active source owner"));
        var coach=source.rows("coach_profile").stream().filter(row->(input.hasNonNull("coachId")?row.path("id").asText().equals(input.path("coachId").asText()):row.path("user_id").asText().equals(owner.toString()))&&row.path("club_id").asText().equals(clubId.toString())&&row.path("active").asBoolean()).findFirst().orElseThrow(()->new IllegalStateException("Select the source coach explicitly when identity links differ"));
        String username=input.path("username").asText(), password=input.path("password").asText();
        Files.createDirectories(destination.getParent()); Path staging=Files.createTempDirectory(destination.getParent(),".legacy-conversion-");
        try {
            var vault=LocalKeyVault.create(staging.resolve("keys.vault"),password.toCharArray());
            var database=new LocalDatabase(staging.resolve("db"),vault.keys().databasePassword(),vault.keys().databaseFileKey());
            new LocalWorkspace(database).create(club.path("name").asText(),coach.path("full_name").asText(),username,password,clubId,owner,UUID.fromString(coach.path("id").asText()));
            var storage=new LocalFiles(staging.resolve("objects"),vault.keys().documentKey());
            Map<String,UUID> fileIds=new LinkedHashMap<>(); Map<String,Object> hashes=new LinkedHashMap<>();
            try(var target=database.connect()) {
                target.setAutoCommit(false);
                try {
                    importActors(source,target,owner,UUID.fromString(coach.path("id").asText()));
                    for(var file:source.rows("stored_file")) {
                        if(!file.path("availability").asText().equals("AVAILABLE"))throw new IllegalStateException("Source file is not available");
                        InputStream original;
                        try{original=objects.open(file);}catch(Exception failedPrimary){
                            if(!file.hasNonNull("backup_bucket")||!file.hasNonNull("backup_object_key")||!file.hasNonNull("sha256"))throw failedPrimary;
                            var backup=file.deepCopy().put("bucket",file.path("backup_bucket").asText()).put("object_key",file.path("backup_object_key").asText());backup.set("object_version",file.path("backup_object_version"));original=objects.open(backup);
                        }
                        var digest=MessageDigest.getInstance("SHA-256");long[] size={0};UUID object;
                        try(var raw=original;var checked=new FilterInputStream(new java.security.DigestInputStream(raw,digest)){
                            @Override public int read(byte[] b,int offset,int length)throws IOException{int count=super.read(b,offset,length);if(count>0){size[0]+=count;if(size[0]>2L*1024*1024*1024)throw new IOException("Source file exceeds conversion limit");}return count;}
                        }){object=storage.write(checked);}
                        String hash=HexFormat.of().formatHex(digest.digest());
                        if(size[0]!=file.path("byte_count").asLong(-1)||(file.hasNonNull("sha256")&&!file.path("sha256").asText().equalsIgnoreCase(hash)))throw new IOException("Source file checksum or size mismatch");
                        String id=file.path("id").asText();UUID.fromString(id);fileIds.put(id,object);hashes.put(id,Map.of("sha256",hash,"bytes",size[0]));
                        try(var query=target.prepareStatement("INSERT INTO legacy_object(source_file_id,object_id,byte_count,sha256) VALUES (?,?,?,?)")){query.setObject(1,UUID.fromString(id));query.setObject(2,object);query.setLong(3,size[0]);query.setString(4,hash);query.executeUpdate();}
                    }
                    var preservedOnly=new LegacyProjection(source,target,fileIds,storage).apply();
                    for(String table:preservedOnly)if(!ARCHIVE_ONLY.contains(table)&&!table.startsWith("flyway_schema_history"))throw new IllegalStateException("Unsupported populated source table: "+table);
                    Map<String,Long> counts=new LinkedHashMap<>();source.tables().forEach((table,rows)->counts.put(table,(long)rows.size()));
                    Map<String,Long> targetCounts=new LinkedHashMap<>();
                    Map<String,String> projections=Map.ofEntries(Map.entry("athletes","athletes"),Map.entry("guardian","guardian"),Map.entry("payments","payments"),Map.entry("exercise","exercise"),Map.entry("training_session","training_details"),Map.entry("training_attendance","training_attendance"),Map.entry("training_item","training_item"),Map.entry("tournament","tournament_details"),Map.entry("belt_exam","belt_exam"),Map.entry("camp","camp"),Map.entry("camp_room","camp_room"),Map.entry("camp_participant","camp_participant"),Map.entry("documents","documents"));
                    for(var projection:projections.entrySet())try(var query=target.createStatement();var rows=query.executeQuery("SELECT COUNT(*) FROM "+projection.getKey())){rows.next();long count=rows.getLong(1);if(count!=source.rows(projection.getValue()).size())throw new IllegalStateException("Projection count mismatch");targetCounts.put(projection.getKey(),count);}
                    var report=new LinkedHashMap<String,Object>();report.put("format",1);report.put("sourceSchema",source.schema());report.put("clubId",clubId.toString());report.put("userId",owner.toString());report.put("coachId",coach.path("id").asText());report.put("sourceCoachUserId",coach.path("user_id").asText());report.put("coachIdentityRebound",!coach.path("user_id").asText().equals(owner.toString()));report.put("sourceCounts",counts);report.put("preservedHistoryTables",preservedOnly);report.put("files",hashes);
                    Map<String,String> documentFiles=new LinkedHashMap<>();
                    for(var document:source.rows("documents"))for(var revision:source.rows("document_revision"))if(revision.path("id").asText().equals(document.path("current_revision_id").asText()))documentFiles.put(document.path("id").asText(),revision.path("stored_file_id").asText());
                    report.put("documentFiles",documentFiles);
                    report.put("targetCounts",targetCounts);
                    String json=new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(report);
                    try(var query=target.prepareStatement("INSERT INTO legacy_import(singleton,report) VALUES (1,?)")){query.setString(1,json);query.executeUpdate();}
                    target.commit();
                    LocalRecoveryExport.save(staging,vault.keys().documentKey(),vault.recoveryKey(),false);
                    LocalArchive.save(staging,database,vault.keys().documentKey(),destination);
                    return Map.of("report",report,"recoveryKey",vault.recoveryKey());
                }catch(Exception failure){target.rollback();throw failure;}
            }
        }finally{try(var files=Files.walk(staging)){for(Path file:files.sorted(Comparator.reverseOrder()).toList())Files.deleteIfExists(file);}}
    }
    private static void importActors(LegacySnapshot source,java.sql.Connection target,UUID owner,UUID selectedCoach)throws Exception{
        Set<UUID> actors=new HashSet<>();
        for(var user:source.rows("_public_app_user"))actors.add(UUID.fromString(user.path("id").asText()));
        for(var rows:source.tables().values())for(var row:rows){var fields=row.fields();while(fields.hasNext()){var field=fields.next();if((field.getKey().equals("user_id")||field.getKey().endsWith("_user_id"))&&!field.getValue().isNull())actors.add(UUID.fromString(field.getValue().asText()));}}
        actors.remove(owner);
        for(UUID actor:actors)try(var query=target.prepareStatement("INSERT INTO local_user(id,username,display_name,password_hash,role,active) VALUES (?,?,?,'!','ASSISTANT',FALSE)")){query.setObject(1,actor);query.setString(2,"legacy_"+actor.toString().replace("-",""));query.setString(3,"Legacy actor "+actor);query.executeUpdate();}
        for(var row:source.rows("coach_profile"))if(!row.path("id").asText().equals(selectedCoach.toString()))try(var query=target.prepareStatement("INSERT INTO coach_profile(id,user_id,club_id,full_name,active) VALUES (?,?,?,?,FALSE)")){query.setObject(1,UUID.fromString(row.path("id").asText()));query.setObject(2,UUID.fromString(row.path("user_id").asText()));query.setObject(3,UUID.fromString(row.path("club_id").asText()));query.setString(4,row.path("full_name").asText());query.executeUpdate();}
    }
    private static String setting(JsonNode input,String name,String environment){String value=input.path(name).asText("");if(value.isBlank())value=System.getenv(environment);if(value==null||value.isBlank())throw new IllegalArgumentException("Missing migration connection setting");return value;}
}
