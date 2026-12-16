BEGIN;
ALTER TABLE tk_orders ADD COLUMN IF NOT EXISTS destination text, ADD COLUMN IF NOT EXISTS reserved boolean DEFAULT false;
CREATE INDEX IF NOT EXISTS tk_tracking7 ON tk_orders(secret);
COMMIT;
