CREATE TABLE tournament_photo (
    id UUID PRIMARY KEY,
    tournament_id UUID NOT NULL REFERENCES tournament(id),
    object_id UUID NOT NULL UNIQUE,
    thumbnail_id UUID NOT NULL UNIQUE,
    title VARCHAR(255) NOT NULL,
    content_type VARCHAR(32) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE INDEX tournament_photo_event ON tournament_photo(tournament_id,created_at);
