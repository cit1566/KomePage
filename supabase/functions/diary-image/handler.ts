const bucketPrefix = "storage://diary-images/";
const uuidPattern = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
const uuid = new RegExp(`^${uuidPattern}$`);
const imagePath = new RegExp(`^(${uuidPattern})/${uuidPattern}\\.(jpg|png|webp|avif)$`);
const signedUrlTtl = 60;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "apikey, authorization, content-type, x-client-info",
  "Cache-Control": "no-store",
};

export type DiaryImage = {
  status: string;
  user_id: string;
  img: string | null;
};

type Dependencies = {
  legacyAnonKey?: string;
  // Only returns a visible diary whose storage object is owned by its author.
  findImage: (diaryId: string, viewerId: string | null) => Promise<DiaryImage | null>;
  getVerifiedUserId: (token: string) => Promise<string | null>;
  sign: (path: string, expiresIn: number) => Promise<string>;
};

function json(status: number, body: Record<string, string>) {
  return Response.json(body, { status, headers: corsHeaders });
}

export function createDiaryImageHandler(deps: Dependencies) {
  return async (request: Request): Promise<Response> => {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
    if (request.method !== "POST") {
      return Response.json({ error: "Method not allowed" }, {
        status: 405,
        headers: { ...corsHeaders, Allow: "POST, OPTIONS" },
      });
    }

    let diaryId: string;
    try {
      const body = await request.json();
      if (!body || typeof body !== "object" || Array.isArray(body) ||
          Object.keys(body).length !== 1 || typeof body.diaryId !== "string" ||
          !uuid.test(body.diaryId)) {
        return json(400, { error: "Expected a diaryId UUID" });
      }
      diaryId = body.diaryId;
    } catch {
      return json(400, { error: "Expected a diaryId UUID" });
    }

    const notFound = () => json(404, { error: "Diary image not found" });
    try {
      const token = /^Bearer ([^\s,]+)$/i.exec(request.headers.get("Authorization") ?? "")?.[1];
      const viewerId = token && token !== deps.legacyAnonKey ? await deps.getVerifiedUserId(token) : null;
      const row = await deps.findImage(diaryId, viewerId);
      if (!row?.img?.startsWith(bucketPrefix)) return notFound();
      const path = row.img.slice(bucketPrefix.length);
      const match = imagePath.exec(path);
      if (!match || match[1] !== row.user_id) return notFound();

      if (row.status !== "published" && viewerId !== row.user_id) return notFound();

      const signed = new URL(await deps.sign(path, signedUrlTtl));
      if (signed.pathname !== `/storage/v1/object/sign/diary-images/${path}` ||
          !signed.searchParams.get("token") || signed.hash) {
        throw new Error("Unexpected Storage signing response");
      }
      // The SDK can sign via an internal gateway. Clients resolve this path against their configured Supabase origin.
      return json(200, { signedUrl: `${signed.pathname}${signed.search}` });
    } catch {
      return json(500, { error: "Could not sign diary image" });
    }
  };
}
