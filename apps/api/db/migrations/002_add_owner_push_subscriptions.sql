-- Migration 002: Add Web Push subscription table for Owner device notifications
-- Safe to run multiple times (idempotent)

CREATE TABLE IF NOT EXISTS owner_push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES owner_users (id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_owner_push_subscriptions_owner
  ON owner_push_subscriptions (owner_user_id);

DROP TRIGGER IF EXISTS trg_owner_push_subscriptions_updated_at ON owner_push_subscriptions;
CREATE TRIGGER trg_owner_push_subscriptions_updated_at
  BEFORE UPDATE ON owner_push_subscriptions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE owner_push_subscriptions ENABLE ROW LEVEL SECURITY;

