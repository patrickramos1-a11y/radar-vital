ALTER TABLE radar_team_private_client_alerts ADD COLUMN created_by_collaborator_id TEXT REFERENCES collaborators(id);
ALTER TABLE radar_team_private_client_alerts ADD COLUMN updated_by_collaborator_id TEXT REFERENCES collaborators(id);
ALTER TABLE radar_team_private_client_alert_events ADD COLUMN actor_collaborator_id TEXT REFERENCES collaborators(id);
