CREATE TABLE camp (
    id UUID PRIMARY KEY,
    club_id UUID NOT NULL REFERENCES club(id),
    title VARCHAR(255) NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL CHECK(end_date>=start_date),
    location VARCHAR(500) NOT NULL,
    camp_fee DECIMAL(12,2) NOT NULL CHECK(camp_fee>=0),
    exam_id UUID UNIQUE REFERENCES belt_exam(id),
    revision BIGINT DEFAULT 0 NOT NULL,
    travel_data CHARACTER LARGE OBJECT DEFAULT '{"vehicles":{},"assignments":{}}' NOT NULL,
    travel_revision BIGINT DEFAULT 0 NOT NULL
);
CREATE TABLE camp_room (
    id UUID PRIMARY KEY,
    camp_id UUID NOT NULL REFERENCES camp(id),
    name VARCHAR(100) NOT NULL,
    capacity INTEGER NOT NULL CHECK(capacity BETWEEN 1 AND 100),
    notes VARCHAR(2000),
    UNIQUE(id,camp_id)
);
CREATE TABLE camp_participant (
    camp_id UUID NOT NULL REFERENCES camp(id),
    athlete_id UUID NOT NULL REFERENCES athletes(id),
    fee_amount DECIMAL(12,2) NOT NULL CHECK(fee_amount>=0),
    fee_paid BOOLEAN DEFAULT FALSE NOT NULL,
    room_id UUID,
    notes VARCHAR(2000),
    PRIMARY KEY(camp_id,athlete_id),
    FOREIGN KEY(room_id,camp_id) REFERENCES camp_room(id,camp_id)
);
ALTER TABLE documents ADD camp_id UUID REFERENCES camp(id);
ALTER TABLE documents ADD CONSTRAINT document_single_event CHECK(tournament_id IS NULL OR camp_id IS NULL);
CREATE INDEX documents_camp ON documents(camp_id,archived);
