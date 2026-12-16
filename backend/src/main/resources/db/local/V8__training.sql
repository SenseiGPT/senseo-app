CREATE TABLE exercise (
    id UUID PRIMARY KEY,
    club_id UUID NOT NULL REFERENCES club(id),
    name VARCHAR(255) NOT NULL,
    category VARCHAR(32) NOT NULL,
    description VARCHAR(12000),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE TABLE training_session (
    id UUID PRIMARY KEY,
    club_id UUID NOT NULL REFERENCES club(id),
    program_group VARCHAR(32) NOT NULL,
    event_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    location VARCHAR(500),
    revision BIGINT DEFAULT 0 NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CHECK (end_time > start_time),
    UNIQUE (club_id, program_group, event_date, start_time)
);
CREATE TABLE training_attendance (
    session_id UUID NOT NULL REFERENCES training_session(id),
    athlete_id UUID NOT NULL REFERENCES athletes(id),
    attendance_status VARCHAR(24) DEFAULT 'REGISTERED' NOT NULL,
    recorded_by_user_id UUID REFERENCES local_user(id),
    revision BIGINT DEFAULT 0 NOT NULL,
    PRIMARY KEY (session_id, athlete_id)
);
CREATE TABLE training_item (
    id UUID PRIMARY KEY,
    session_id UUID NOT NULL REFERENCES training_session(id),
    exercise_id UUID NOT NULL REFERENCES exercise(id),
    duration_min INTEGER CHECK (duration_min > 0),
    notes VARCHAR(12000),
    sequence_order INTEGER NOT NULL,
    UNIQUE (session_id, sequence_order)
);
