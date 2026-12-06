-- Cópia das tabelas privadas do Radar (esquema radar_team_private), que a API do Supabase não
-- mostra nem com chave de serviço. Rodar no SQL Editor do Supabase (projeto do Radar), baixar o
-- resultado como JSON e salvar em cloudflare/export/privado.json (pasta fora do Git).
-- Depois: node cloudflare/tools/import-private.mjs cloudflare/export/privado.json
-- Sessões ficam de fora (quem entrar no site novo abre sessão nova).
select json_build_object(
  'radar_team_private_integrations',           (select coalesce(json_agg(t), '[]') from radar_team_private.integrations t),
  'radar_team_private_alert_admins',           (select coalesce(json_agg(t), '[]') from radar_team_private.alert_admins t),
  'radar_team_private_alert_client_access',    (select coalesce(json_agg(t), '[]') from radar_team_private.alert_client_access t),
  'radar_team_private_confirmed_client_units', (select coalesce(json_agg(t), '[]') from radar_team_private.confirmed_client_units t),
  'radar_team_private_alerts',                 (select coalesce(json_agg(t), '[]') from radar_team_private.alerts t),
  'radar_team_private_client_alerts',          (select coalesce(json_agg(t), '[]') from radar_team_private.client_alerts t),
  'radar_team_private_client_alert_events',    (select coalesce(json_agg(t), '[]') from radar_team_private.client_alert_events t),
  'radar_team_private_pin_accounts',           (select coalesce(json_agg(t), '[]') from radar_team_private.pin_accounts t),
  'radar_team_private_ramon_oauth_grants',     (select coalesce(json_agg(t), '[]') from radar_team_private.ramon_oauth_grants t),
  'radar_team_private_ramon_oauth_events',     (select coalesce(json_agg(t), '[]') from radar_team_private.ramon_oauth_events t)
) as dados;
