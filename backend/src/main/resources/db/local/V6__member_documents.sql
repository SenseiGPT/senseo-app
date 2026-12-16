CREATE TABLE documents (
    id UUID PRIMARY KEY,
    athlete_id UUID NOT NULL REFERENCES athletes(id),
    object_id UUID NOT NULL UNIQUE,
    title VARCHAR(240) NOT NULL,
    document_type VARCHAR(40) NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    file_size BIGINT NOT NULL CHECK(file_size >= 0),
    expires_at DATE,
    note VARCHAR(12000),
    archived BOOLEAN NOT NULL DEFAULT FALSE,
    revision BIGINT NOT NULL DEFAULT 0,
    uploaded_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_local_documents_member ON documents(athlete_id,archived,uploaded_at);
