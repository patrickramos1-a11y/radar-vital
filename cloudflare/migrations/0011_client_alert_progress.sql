-- Keep operational progress distinct from the original event, history and notification.
CREATE TABLE radar_team_private_client_alert_reads (
  alert_id TEXT NOT NULL REFERENCES radar_team_private_client_alerts(id) ON DELETE CASCADE,
  collaborator_id TEXT NOT NULL REFERENCES collaborators(id),
  read_at TEXT NOT NULL,
  PRIMARY KEY (alert_id, collaborator_id)
);

CREATE TABLE radar_team_private_client_alert_progress (
  alert_id TEXT PRIMARY KEY NOT NULL REFERENCES radar_team_private_client_alerts(id) ON DELETE CASCADE,
  pinned_at TEXT,
  completed_at TEXT,
  changed_by TEXT NOT NULL REFERENCES collaborators(id),
  CHECK (pinned_at IS NULL OR completed_at IS NULL)
);

CREATE TABLE radar_team_private_client_alert_progress_events (
  id INTEGER PRIMARY KEY,
  alert_id TEXT NOT NULL,
  collaborator_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('read', 'unread', 'pin', 'unpin', 'complete', 'reopen')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00')
);

CREATE INDEX radar_team_client_alert_progress_events_by_alert
  ON radar_team_private_client_alert_progress_events(alert_id, id);

CREATE TRIGGER radar_team_client_alert_progress_read
  AFTER INSERT ON radar_team_private_client_alert_reads
BEGIN
  INSERT INTO radar_team_private_client_alert_progress_events (alert_id, collaborator_id, action)
  VALUES (NEW.alert_id, NEW.collaborator_id, 'read');
END;

CREATE TRIGGER radar_team_client_alert_progress_unread
  BEFORE DELETE ON radar_team_private_client_alert_reads
  WHEN EXISTS (SELECT 1 FROM radar_team_private_client_alerts WHERE id = OLD.alert_id)
BEGIN
  INSERT INTO radar_team_private_client_alert_progress_events (alert_id, collaborator_id, action)
  VALUES (OLD.alert_id, OLD.collaborator_id, 'unread');
END;

CREATE TRIGGER radar_team_client_alert_progress_created
  AFTER INSERT ON radar_team_private_client_alert_progress
  WHEN NEW.pinned_at IS NOT NULL OR NEW.completed_at IS NOT NULL
BEGIN
  INSERT INTO radar_team_private_client_alert_progress_events (alert_id, collaborator_id, action)
  VALUES (NEW.alert_id, NEW.changed_by, CASE WHEN NEW.completed_at IS NOT NULL THEN 'complete' ELSE 'pin' END);
END;

CREATE TRIGGER radar_team_client_alert_progress_changed
  AFTER UPDATE OF pinned_at, completed_at ON radar_team_private_client_alert_progress
  WHEN OLD.pinned_at IS NOT NEW.pinned_at OR OLD.completed_at IS NOT NEW.completed_at
BEGIN
  INSERT INTO radar_team_private_client_alert_progress_events (alert_id, collaborator_id, action)
  VALUES (NEW.alert_id, NEW.changed_by,
    CASE WHEN NEW.completed_at IS NOT NULL THEN 'complete'
         WHEN OLD.completed_at IS NOT NULL THEN 'reopen'
         WHEN NEW.pinned_at IS NOT NULL THEN 'pin'
         ELSE 'unpin' END);
END;
