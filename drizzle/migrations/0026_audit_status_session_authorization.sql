-- A verified PIN session, not a client supplied name, authorizes audit changes.
-- The owner row is fixed by UUID at migration time so a later name edit cannot
-- grant completion rights to another collaborator.
CREATE TABLE IF NOT EXISTS radar_team_private.audit_completion_approvers (
  collaborator_id uuid PRIMARY KEY REFERENCES public.collaborators(id)
);

DO $$
BEGIN
  IF (SELECT count(*) FROM public.collaborators
      WHERE is_active AND role = 'admin' AND lower(btrim(name)) LIKE 'patrick%') <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one active Patrick administrator for audit completion';
  END IF;
END $$;

INSERT INTO radar_team_private.audit_completion_approvers (collaborator_id)
SELECT id FROM public.collaborators
WHERE is_active AND role = 'admin' AND lower(btrim(name)) LIKE 'patrick%'
ON CONFLICT (collaborator_id) DO NOTHING;

REVOKE ALL ON radar_team_private.audit_completion_approvers FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.update_audit_client_item_v3(
  p_item_id uuid,
  p_status text,
  p_notes text DEFAULT NULL,
  p_assignee_id uuid DEFAULT NULL,
  p_token text DEFAULT NULL
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_actor public.collaborators%ROWTYPE;
  v_item public.audit_client_items%ROWTYPE;
  v_audit_status text;
  v_approver boolean;
BEGIN
  SELECT c.* INTO v_actor FROM public.collaborators c
  WHERE c.id = radar_team_private.session_collaborator(p_token);
  IF v_actor.id IS NULL THEN RAISE EXCEPTION 'verified_session_required'; END IF;

  SELECT * INTO v_item FROM public.audit_client_items WHERE id = p_item_id FOR UPDATE;
  IF v_item.id IS NULL THEN RAISE EXCEPTION 'audit_client_item_not_found'; END IF;
  SELECT status INTO v_audit_status FROM public.audits WHERE id = v_item.audit_id;
  IF v_audit_status <> 'active' THEN RAISE EXCEPTION 'audit_not_active'; END IF;

  SELECT EXISTS (SELECT 1 FROM radar_team_private.audit_completion_approvers a
    WHERE a.collaborator_id = v_actor.id) INTO v_approver;
  IF p_status = 'completed' AND v_item.status IS DISTINCT FROM 'completed' AND NOT v_approver THEN
    RAISE EXCEPTION 'patrick_completion_required';
  END IF;
  -- Validation may follow Patrick's completion; it cannot skip that step.
  IF p_status = 'validated' AND v_item.status NOT IN ('completed', 'validated') AND NOT v_approver THEN
    RAISE EXCEPTION 'completion_required_before_validation';
  END IF;

  -- Collaborators may change situation, never the assignee or observation.
  IF v_actor.role <> 'admin' THEN
    p_notes := v_item.notes;
    p_assignee_id := v_item.assignee_id;
  END IF;

  PERFORM public.update_audit_client_item_v2(
    p_item_id, p_status, p_notes, p_assignee_id, v_actor.name
  );
END $$;

REVOKE ALL ON FUNCTION public.update_audit_client_item_v3(uuid,text,text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_audit_client_item_v3(uuid,text,text,uuid,text) TO anon, authenticated;

-- Criteria remain with Patrick because the existing function automatically
-- marks an item completed when the final criterion is evaluated.
CREATE OR REPLACE FUNCTION public.update_audit_client_result_v2(
  p_result_id uuid,
  p_result text,
  p_notes text DEFAULT NULL,
  p_evidence_url text DEFAULT NULL,
  p_token text DEFAULT NULL
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_actor public.collaborators%ROWTYPE;
  v_audit_status text;
BEGIN
  SELECT c.* INTO v_actor FROM public.collaborators c
  WHERE c.id = radar_team_private.session_collaborator(p_token)
    AND EXISTS (SELECT 1 FROM radar_team_private.audit_completion_approvers a
      WHERE a.collaborator_id = c.id);
  IF v_actor.id IS NULL THEN RAISE EXCEPTION 'patrick_completion_required'; END IF;

  SELECT a.status INTO v_audit_status
  FROM public.audit_client_results r
  JOIN public.audit_client_items i ON i.id = r.audit_client_item_id
  JOIN public.audits a ON a.id = i.audit_id
  WHERE r.id = p_result_id;
  IF v_audit_status <> 'active' THEN RAISE EXCEPTION 'audit_not_active'; END IF;

  PERFORM public.update_audit_client_result(
    p_result_id, p_result, p_notes, p_evidence_url, v_actor.name
  );
END $$;

REVOKE ALL ON FUNCTION public.update_audit_client_result_v2(uuid,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_audit_client_result_v2(uuid,text,text,text,text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
