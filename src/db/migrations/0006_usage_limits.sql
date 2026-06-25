-- Enclave usage limits: every organization is on a plan whose quotas are defined in code
-- (src/server/usage/plans.ts). limit_overrides holds per-organization exceptions, e.g.
-- {"cards": 5000} or {"apiRequests": null} for unlimited.
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS plan VARCHAR(32) NOT NULL DEFAULT 'free';
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS limit_overrides JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Organizations that existed before limits were introduced are grandfathered onto 'pro', so the
-- migration never blocks a workspace that was already working. New organizations start on 'free'.
UPDATE organizations SET plan = 'pro';

-- Metered usage per organization, metric and period (API requests per UTC day). One atomic upsert
-- per request, shared by every app instance.
CREATE TABLE IF NOT EXISTS organization_usage_counters (
  organization_id VARCHAR(64) NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  metric VARCHAR(32) NOT NULL,
  period_start TIMESTAMPTZ NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (organization_id, metric, period_start)
);
CREATE INDEX IF NOT EXISTS organization_usage_counters_period_idx ON organization_usage_counters(period_start);
