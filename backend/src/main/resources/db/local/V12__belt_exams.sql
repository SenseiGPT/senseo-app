CREATE TABLE belt_exam (
    id UUID PRIMARY KEY,
    club_id UUID NOT NULL REFERENCES club(id),
    title VARCHAR(255) NOT NULL,
    exam_date DATE NOT NULL,
    location VARCHAR(500) NOT NULL,
    exam_data CHARACTER LARGE OBJECT NOT NULL,
    revision BIGINT DEFAULT 0 NOT NULL,
    completed_at TIMESTAMP WITH TIME ZONE,
    completed_by UUID REFERENCES local_user(id)
);
CREATE TABLE belt_exam_result (
    exam_id UUID NOT NULL REFERENCES belt_exam(id),
    athlete_id UUID NOT NULL REFERENCES athletes(id),
    rank_before VARCHAR(32) NOT NULL,
    target_rank VARCHAR(32) NOT NULL,
    outcome VARCHAR(16) NOT NULL CHECK(outcome IN ('PASSED','FAILED','ABSENT')),
    PRIMARY KEY(exam_id,athlete_id)
);
