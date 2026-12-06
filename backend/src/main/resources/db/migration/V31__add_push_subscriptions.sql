CREATE TABLE push_subscriptions (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    endpoint varchar(2048) NOT NULL,
    p256dh varchar(100) NOT NULL,
    auth varchar(50) NOT NULL,
    updated_at timestamp(6) with time zone NOT NULL,
    CONSTRAINT push_subscriptions_pkey PRIMARY KEY (id),
    CONSTRAINT push_subscriptions_endpoint_key UNIQUE (endpoint),
    CONSTRAINT push_subscriptions_user_fkey FOREIGN KEY (user_id) REFERENCES app_users (id) ON DELETE CASCADE
);

CREATE INDEX push_subscriptions_user_idx ON push_subscriptions (user_id, updated_at);
