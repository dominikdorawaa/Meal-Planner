ALTER TABLE user_profiles ADD COLUMN health_consent_at timestamptz;
ALTER TABLE user_profiles ADD COLUMN health_consent_version varchar(20);
