-- Migration 001: Add numeric stock tracking to products
-- Safe to run multiple times (idempotent)

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS stock INTEGER NOT NULL DEFAULT 20 CHECK (stock >= 0);

