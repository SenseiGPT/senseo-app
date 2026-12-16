ALTER TABLE tournament ADD travel_data CHARACTER LARGE OBJECT DEFAULT '{"vehicles":{},"assignments":{}}' NOT NULL;
ALTER TABLE tournament ADD travel_revision BIGINT DEFAULT 0 NOT NULL;
ALTER TABLE documents ADD tournament_id UUID REFERENCES tournament(id);
CREATE INDEX documents_tournament ON documents(tournament_id,archived);
