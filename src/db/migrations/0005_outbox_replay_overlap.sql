-- Replay re-sends events published shortly before the client's last-seen event (they can carry a
-- lower seq when transactions commit out of seq order). This index serves that time-range probe.
CREATE INDEX IF NOT EXISTS outbox_org_published_idx ON collaboration_events(organization_id, published_at);
