import "server-only";

// ═══════════════════════════════════════════════════════════════
//  أدوات إدارة وحذف ملفات Supabase Storage لحماية الباقة المجانية
// ═══════════════════════════════════════════════════════════════

function getStorageConfig() {
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const bucket = process.env.SUPABASE_BUCKET || "workshops";
  return { supabaseUrl, serviceKey, bucket };
}

/** استخراج المسار الداخلي داخل البكت من رابط عام لـ Supabase Storage */
export function extractSupabaseStoragePath(url: string | null | undefined): { bucket: string; path: string } | null {
  if (!url) return null;
  try {
    const clean = url.split("?")[0];
    const match = clean.match(/\/storage\/v1\/object\/public\/([^/]+)\/(.+)$/);
    if (!match) return null;
    return {
      bucket: decodeURIComponent(match[1]),
      path: decodeURIComponent(match[2]),
    };
  } catch {
    return null;
  }
}

/** حذف ملف واحد أو عدة ملفات من Supabase Storage بدون التأثير على الباقي */
export async function deleteSupabaseStorageObjects(
  paths: string[],
  overrideBucket?: string
): Promise<number> {
  const cleanPaths = Array.from(new Set(paths.map((p) => p.replace(/^\/+/, "").trim()).filter(Boolean)));
  if (cleanPaths.length === 0) return 0;

  const { supabaseUrl, serviceKey, bucket } = getStorageConfig();
  if (!supabaseUrl || !serviceKey) return 0;

  const targetBucket = overrideBucket || bucket;
  try {
    const res = await fetch(`${supabaseUrl}/storage/v1/object/${targetBucket}`, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prefixes: cleanPaths }),
    });
    if (!res.ok) return 0;
    return cleanPaths.length;
  } catch {
    return 0;
  }
}

/** حذف قائمة روابط عامة من Supabase Storage تلقائيًا */
export async function deleteSupabasePublicUrls(urls: (string | null | undefined)[]): Promise<number> {
  const byBucket = new Map<string, string[]>();
  for (const url of urls) {
    const parsed = extractSupabaseStoragePath(url);
    if (!parsed) continue;
    const list = byBucket.get(parsed.bucket) ?? [];
    list.push(parsed.path);
    byBucket.set(parsed.bucket, list);
  }
  let deleted = 0;
  for (const [b, paths] of byBucket.entries()) {
    deleted += await deleteSupabaseStorageObjects(paths, b);
  }
  return deleted;
}
