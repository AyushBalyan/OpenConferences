-- The email-log list is filtered by template and read newest first. With only
-- (conferenceId, createdAt) to go by, Postgres read every log of the conference
-- to find the few of one template: 0.3-0.45s in production on a cold cache.
-- This index lets it read just the rows it returns.
CREATE INDEX "notification_logs_conferenceId_templateKey_createdAt_id_idx"
  ON "notification_logs" ("conferenceId", "templateKey", "createdAt", "id");
