CREATE TABLE recipe_imports (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    attempt_id uuid,
    status varchar(20) NOT NULL,
    language varchar(20) NOT NULL,
    items jsonb,
    error_key varchar(100),
    created_at timestamp(6) with time zone NOT NULL,
    started_at timestamp(6) with time zone,
    finished_at timestamp(6) with time zone,
    resolved_at timestamp(6) with time zone,
    CONSTRAINT recipe_imports_pkey PRIMARY KEY (id),
    CONSTRAINT recipe_imports_user_fkey FOREIGN KEY (user_id) REFERENCES app_users (id) ON DELETE CASCADE,
    CONSTRAINT recipe_imports_attempt_fkey FOREIGN KEY (attempt_id) REFERENCES recipe_import_attempts (id) ON DELETE SET NULL
);

CREATE INDEX recipe_imports_user_created_at_idx ON recipe_imports (user_id, created_at);
CREATE INDEX recipe_imports_status_idx ON recipe_imports (status);
