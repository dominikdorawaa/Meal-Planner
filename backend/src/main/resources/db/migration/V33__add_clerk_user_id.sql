ALTER TABLE app_users ADD COLUMN clerk_user_id varchar(255);
ALTER TABLE app_users ADD CONSTRAINT app_users_clerk_user_id_key UNIQUE (clerk_user_id);
ALTER TABLE app_users ALTER COLUMN password_hash DROP NOT NULL;
