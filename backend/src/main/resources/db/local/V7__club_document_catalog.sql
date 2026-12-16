ALTER TABLE documents ALTER COLUMN athlete_id DROP NOT NULL;
ALTER TABLE documents ADD COLUMN category VARCHAR(40);
UPDATE documents SET category=document_type;
