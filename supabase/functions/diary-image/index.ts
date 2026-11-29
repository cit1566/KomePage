import { createClient } from "npm:@supabase/supabase-js@2.119.0";
import { createDiaryImageHandler, type DiaryImage } from "./handler.ts";

const url = Deno.env.get("SUPABASE_URL");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!url || !serviceKey) throw new Error("Missing Supabase function configuration");

// The privileged client never inherits any headers from the caller.
const admin = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
});

Deno.serve(createDiaryImageHandler({
  legacyAnonKey: Deno.env.get("SUPABASE_ANON_KEY"),
  async findImage(diaryId, viewerId) {
    const { data, error } = await admin.rpc("kome_diary_image_for_signing", { diary_id: diaryId, viewer_uid: viewerId })
      .maybeSingle<DiaryImage>();
    if (error) throw error;
    return data;
  },
  async getVerifiedUserId(token) {
    // GoTrue validates the caller's token; its claims are never decoded locally.
    const { data, error } = await admin.auth.getUser(token);
    return error || data.user?.is_anonymous ? null : data.user?.id ?? null;
  },
  async sign(path, expiresIn) {
    const { data, error } = await admin.storage.from("diary-images").createSignedUrl(path, expiresIn);
    if (error) throw error;
    if (!data?.signedUrl) throw new Error("Storage returned no signed URL");
    return data.signedUrl;
  },
}));
