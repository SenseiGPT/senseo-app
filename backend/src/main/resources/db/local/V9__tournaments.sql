CREATE TABLE tournament (
    id UUID PRIMARY KEY,
    club_id UUID NOT NULL REFERENCES club(id),
    name VARCHAR(255) NOT NULL,
    event_date DATE NOT NULL,
    location VARCHAR(500),
    tournament_type VARCHAR(32) NOT NULL,
    organizer VARCHAR(500),
    preparation_notes VARCHAR(12000),
    post_notes VARCHAR(12000),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE TABLE tournament_entry (
    id UUID PRIMARY KEY,
    tournament_id UUID NOT NULL REFERENCES tournament(id),
    athlete_id UUID NOT NULL REFERENCES athletes(id),
    entry_data CHARACTER LARGE OBJECT NOT NULL,
    revision BIGINT DEFAULT 0 NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    UNIQUE(tournament_id,athlete_id)
);
