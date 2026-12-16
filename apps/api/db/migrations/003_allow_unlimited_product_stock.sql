-- Migration 003: Allow NULL stock on products for made-to-order (unlimited) items
-- Safe to run multiple times (idempotent)

ALTER TABLE products
  ALTER COLUMN stock DROP NOT NULL;

