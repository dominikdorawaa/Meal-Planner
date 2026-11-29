CREATE TABLE recipe_import_attempts (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    status varchar(20) NOT NULL,
    created_at timestamp(6) with time zone NOT NULL DEFAULT now(),
    CONSTRAINT recipe_import_attempts_pkey PRIMARY KEY (id),
    CONSTRAINT recipe_import_attempts_user_fkey FOREIGN KEY (user_id) REFERENCES app_users (id) ON DELETE CASCADE
);

CREATE INDEX recipe_import_attempts_created_at_idx ON recipe_import_attempts (created_at);
CREATE INDEX recipe_import_attempts_user_created_at_idx ON recipe_import_attempts (user_id, created_at);
