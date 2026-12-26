ALTER TABLE batches ADD COLUMN happy_hour_lead_mins INTEGER NOT NULL DEFAULT 60 CHECK(happy_hour_lead_mins >= 15 AND happy_hour_lead_mins <= 2880);
