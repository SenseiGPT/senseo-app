CREATE TABLE payments (
    id UUID PRIMARY KEY,
    athlete_id UUID NOT NULL REFERENCES athletes(id),
    pay_month VARCHAR(7) NOT NULL,
    paid BOOLEAN NOT NULL DEFAULT FALSE,
    paid_at TIMESTAMP WITH TIME ZONE,
    recorded_by_user_id UUID REFERENCES local_user(id),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(athlete_id,pay_month),
    CHECK ((paid AND paid_at IS NOT NULL) OR (NOT paid AND paid_at IS NULL))
);
CREATE INDEX idx_local_payment_month ON payments(pay_month,athlete_id);
