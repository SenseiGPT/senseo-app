CREATE TABLE legacy_record (
    source_table VARCHAR(128) NOT NULL,
    row_number BIGINT NOT NULL,
    row_data CHARACTER LARGE OBJECT NOT NULL,
    PRIMARY KEY(source_table,row_number)
);
CREATE TABLE legacy_object (
    source_file_id UUID PRIMARY KEY,
    object_id UUID NOT NULL,
    byte_count BIGINT NOT NULL,
    sha256 VARCHAR(64) NOT NULL
);
CREATE TABLE legacy_import (
    singleton INTEGER PRIMARY KEY CHECK(singleton=1),
    report CHARACTER LARGE OBJECT NOT NULL
);
ALTER TABLE belt_exam_result ALTER COLUMN rank_before DROP NOT NULL;
