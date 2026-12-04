-- Apply after the frontend has switched to the session-scoped v3/v2 RPCs.
-- The old endpoints trust p_actor_name and permit completing an audit item
-- without a verified Patrick session.
REVOKE EXECUTE ON FUNCTION public.update_audit_client_item(uuid,text,text,text)
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.update_audit_client_item_v2(uuid,text,text,uuid,text)
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.update_audit_client_result(uuid,text,text,text,text)
  FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
