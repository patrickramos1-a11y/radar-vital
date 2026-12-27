ALTER TABLE collaborators ADD COLUMN is_service_account INTEGER NOT NULL DEFAULT 0 CHECK (is_service_account IN (0, 1));
UPDATE collaborators SET is_service_account = 1 WHERE name = 'Radar · Gmail Projetos' AND user_id IS NULL;
