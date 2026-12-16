CREATE TABLE athletes (
    id UUID PRIMARY KEY,
    club_id UUID NOT NULL REFERENCES club(id),
    first_name VARCHAR(120) NOT NULL,
    middle_name VARCHAR(120),
    last_name VARCHAR(120) NOT NULL,
    birth_date DATE NOT NULL,
    program_group VARCHAR(32) NOT NULL CHECK (program_group IN ('SMALL_GROUP', 'BIG_GROUP')),
    status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'SUSPENDED', 'GRADUATED')),
    joined_date DATE NOT NULL,
    revision BIGINT NOT NULL DEFAULT 0
);
CREATE INDEX idx_local_athletes_name ON athletes (club_id, last_name, first_name, id);
