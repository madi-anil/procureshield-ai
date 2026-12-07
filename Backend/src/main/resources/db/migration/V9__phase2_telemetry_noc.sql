CREATE TABLE IF NOT EXISTS ai_gateway_usage_logs (
                                                     id              BIGSERIAL PRIMARY KEY,
                                                     product_id      BIGINT NOT NULL REFERENCES products(id),
    user_id         BIGINT,
    model_name      VARCHAR(100) NOT NULL,
    prompt_tokens   INTEGER NOT NULL DEFAULT 0 CHECK (prompt_tokens >= 0),
    completion_tokens INTEGER NOT NULL DEFAULT 0 CHECK (completion_tokens >= 0),
    cost_usd        NUMERIC(12, 4) NOT NULL DEFAULT 0.0000 CHECK (cost_usd >= 0),
    policy_status   VARCHAR(32) NOT NULL DEFAULT 'ALLOWED',
    recorded_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

CREATE INDEX IF NOT EXISTS idx_ai_gateway_usage_product_recorded
    ON ai_gateway_usage_logs (product_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS noc_health_checks (
                                                 id              BIGSERIAL PRIMARY KEY,
                                                 product_id      BIGINT NOT NULL REFERENCES products(id),
    target_url      VARCHAR(500) NOT NULL,
    status_code     INTEGER,
    latency_ms      BIGINT NOT NULL DEFAULT 0 CHECK (latency_ms >= 0),
    is_healthy      BOOLEAN NOT NULL,
    error_detail    TEXT,
    recorded_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

CREATE INDEX IF NOT EXISTS idx_noc_health_product_recorded
    ON noc_health_checks (product_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS governance_alert_states (
                                                       id              BIGSERIAL PRIMARY KEY,
                                                       product_id      BIGINT NOT NULL REFERENCES products(id),
    alert_key       VARCHAR(160) NOT NULL,
    alert_type      VARCHAR(64) NOT NULL,
    last_triggered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_governance_alert_product_key UNIQUE (product_id, alert_key)
    );

-- Prevent UPDATE or DELETE on append-only telemetry tables
CREATE OR REPLACE FUNCTION prevent_telemetry_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Telemetry table % is append-only; % is not allowed', TG_TABLE_NAME, TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS trg_ai_gateway_usage_no_update ON ai_gateway_usage_logs;
CREATE TRIGGER trg_ai_gateway_usage_no_update
    BEFORE UPDATE OR DELETE ON ai_gateway_usage_logs
    FOR EACH ROW
    EXECUTE FUNCTION prevent_telemetry_mutation();

DROP TRIGGER IF EXISTS trg_noc_health_no_update ON noc_health_checks;
CREATE TRIGGER trg_noc_health_no_update
    BEFORE UPDATE OR DELETE ON noc_health_checks
    FOR EACH ROW
    EXECUTE FUNCTION prevent_telemetry_mutation();