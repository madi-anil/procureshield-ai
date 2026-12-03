ALTER TABLE purchase_orders
    ADD COLUMN IF NOT EXISTS auditor_recommendation VARCHAR(32),
    ADD COLUMN IF NOT EXISTS auditor_notes TEXT;