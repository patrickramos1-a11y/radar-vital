import { createClient } from "@supabase/supabase-js";
import type { Notice, NoticeDraft } from "./model";

export const noticesClient = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  {
    auth: {
      // Separate from the legacy Radar profile picker and never persisted to disk.
      storageKey: "radar-private-notices",
      persistSession: false,
      detectSessionInUrl: false,
      autoRefreshToken: true,
    },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  },
);

export async function loadNotices(userId: string) {
  const membership = await noticesClient.from("radar_notice_members")
    .select("can_publish").eq("user_id", userId).maybeSingle();
  if (membership.error) throw membership.error;
  if (!membership.data) return null;

  const alerts = await noticesClient.from("radar_notices")
    .select("id,external_key,kind,category,priority,title,summary,next_step,due_on,created_at")
    .order("created_at", { ascending: false }).order("id").limit(101);
  if (alerts.error) throw alerts.error;
  const notices = (alerts.data ?? []).slice(0, 100) as Notice[];
  const seen = notices.length
    ? await noticesClient.from("radar_notice_reads").select("notice_id")
      .eq("user_id", userId).in("notice_id", notices.map((card) => card.id))
    : { data: [], error: null };
  if (seen.error) throw seen.error;
  return {
    canPublish: Boolean(membership.data.can_publish),
    notices,
    hasMore: (alerts.data?.length ?? 0) > 100,
    readIds: new Set<string>((seen.data ?? []).map((row) => row.notice_id)),
  };
}

export async function markNotice(id: string, userId: string, alreadyRead: boolean) {
  const result = alreadyRead
    ? await noticesClient.from("radar_notice_reads").delete().eq("user_id", userId).eq("notice_id", id)
    : await noticesClient.from("radar_notice_reads").upsert(
      { user_id: userId, notice_id: id },
      { onConflict: "user_id,notice_id", ignoreDuplicates: true },
    );
  if (result.error) throw result.error;
}

export async function publishNoticeBatch(items: NoticeDraft[]) {
  const result = await noticesClient.from("radar_notices").upsert(items, { onConflict: "external_key" });
  if (result.error) throw result.error;
}
