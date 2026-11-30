CREATE TABLE radar_team_private.ramon_oauth_grants (
 user_id uuid PRIMARY KEY,
 collaborator_id uuid NOT NULL REFERENCES public.collaborators(id),
 enabled boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE radar_team_private.ramon_oauth_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON radar_team_private.ramon_oauth_grants FROM PUBLIC, anon, authenticated;
CREATE TABLE radar_team_private.ramon_oauth_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 user_id uuid NOT NULL,
 collaborator_id uuid,
 action text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE radar_team_private.ramon_oauth_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON radar_team_private.ramon_oauth_events FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.ramon_oauth_bind(p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_user uuid := auth.uid(); v_collaborator uuid;
BEGIN
 IF v_user IS NULL OR nullif(auth.jwt()->>'client_id','') IS NOT NULL THEN
  RETURN jsonb_build_object('ok',false,'error','account_session_required');
 END IF;
 v_collaborator := radar_team_private.session_collaborator(p_token);
 IF v_collaborator IS NULL OR NOT EXISTS (
  SELECT 1 FROM radar_team_private.alert_admins a JOIN public.collaborators c ON c.id=a.collaborator_id
  WHERE a.collaborator_id=v_collaborator AND c.is_active
 ) THEN RETURN jsonb_build_object('ok',false,'error','verified_admin_required'); END IF;
 INSERT INTO radar_team_private.ramon_oauth_grants(user_id,collaborator_id)
 VALUES(v_user,v_collaborator) ON CONFLICT(user_id) DO UPDATE SET
 collaborator_id=excluded.collaborator_id,enabled=true,updated_at=now();
 INSERT INTO radar_team_private.ramon_oauth_events(user_id,collaborator_id,action) VALUES(v_user,v_collaborator,'authorized');
 RETURN jsonb_build_object('ok',true,'enabled',true);
END $$;

CREATE FUNCTION public.ramon_oauth_status() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT jsonb_build_object('ok',auth.uid() IS NOT NULL,'enabled',EXISTS (
  SELECT 1 FROM radar_team_private.ramon_oauth_grants g
  JOIN radar_team_private.alert_admins a ON a.collaborator_id=g.collaborator_id
  JOIN public.collaborators c ON c.id=g.collaborator_id
  JOIN radar_team_private.integrations i ON i.id='ramon'
  WHERE g.user_id=auth.uid() AND g.enabled AND c.is_active AND i.enabled
 ))
$$;

CREATE FUNCTION public.ramon_oauth_revoke() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_user uuid := auth.uid(); v_collaborator uuid;
BEGIN
 IF v_user IS NULL OR nullif(auth.jwt()->>'client_id','') IS NOT NULL THEN
  RETURN jsonb_build_object('ok',false,'error','account_session_required');
 END IF;
 UPDATE radar_team_private.ramon_oauth_grants SET enabled=false,updated_at=now()
 WHERE user_id=v_user RETURNING collaborator_id INTO v_collaborator;
 INSERT INTO radar_team_private.ramon_oauth_events(user_id,collaborator_id,action) VALUES(v_user,v_collaborator,'revoked');
 RETURN jsonb_build_object('ok',true,'enabled',false);
END $$;

CREATE FUNCTION radar_team_private.require_ramon_oauth() RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 IF auth.uid() IS NULL OR nullif(auth.jwt()->>'client_id','') IS NULL OR NOT EXISTS (
  SELECT 1 FROM radar_team_private.ramon_oauth_grants g
  JOIN radar_team_private.alert_admins a ON a.collaborator_id=g.collaborator_id
  JOIN public.collaborators c ON c.id=g.collaborator_id
  JOIN radar_team_private.integrations i ON i.id='ramon'
  WHERE g.user_id=auth.uid() AND g.enabled AND c.is_active AND i.enabled
 ) THEN RAISE EXCEPTION 'ramon_oauth_forbidden' USING ERRCODE='42501'; END IF;
END $$;

CREATE FUNCTION public.ramon_oauth_lookup_clients(p_query text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 PERFORM radar_team_private.require_ramon_oauth();
 RETURN public.ramon_lookup_clients(p_query);
END $$;

CREATE FUNCTION public.ramon_oauth_upsert_alert(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_result jsonb; v_collaborator uuid;
BEGIN
 PERFORM radar_team_private.require_ramon_oauth();
 v_result := public.ramon_upsert_alert(p);
 SELECT collaborator_id INTO v_collaborator FROM radar_team_private.ramon_oauth_grants WHERE user_id=auth.uid();
 INSERT INTO radar_team_private.ramon_oauth_events(user_id,collaborator_id,action)
 VALUES(auth.uid(),v_collaborator,CASE WHEN coalesce((v_result->>'ok')::boolean,false) THEN 'alert_upserted' ELSE 'alert_refused' END);
 RETURN v_result;
END $$;

REVOKE ALL ON FUNCTION public.ramon_oauth_bind(text),public.ramon_oauth_status(),public.ramon_oauth_revoke(),public.ramon_oauth_lookup_clients(text),public.ramon_oauth_upsert_alert(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ramon_oauth_bind(text),public.ramon_oauth_status(),public.ramon_oauth_revoke(),public.ramon_oauth_lookup_clients(text),public.ramon_oauth_upsert_alert(jsonb) TO authenticated;
REVOKE ALL ON FUNCTION radar_team_private.require_ramon_oauth() FROM PUBLIC,anon,authenticated;