import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "crypto";
import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { canUser, isAdminRole, MODULES } from "@/lib/permissions";
import { getSettingCached, invalidateSettingCache } from "@/lib/platform";

const KEY_HASH_SETTING = "automation_api_key_hash";
const KEY_META_SETTING = "automation_api_key_meta";

export interface AutomationKeyMeta {
  active: boolean;
  prefix?: string;
  createdAt?: string;
  createdByEmail?: string;
}

function sha256Hex(raw: string): string {
  return createHash("sha256").update(raw, "utf8").digest("hex");
}

function safeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
  } catch {
    return false;
  }
}

export async function getAutomationKeyMeta(): Promise<AutomationKeyMeta> {
  const [hash, metaRaw] = await Promise.all([
    getSettingCached(KEY_HASH_SETTING),
    getSettingCached(KEY_META_SETTING),
  ]);
  if (!hash) {
    return { active: false };
  }
  try {
    const parsed = metaRaw ? (JSON.parse(metaRaw) as Partial<AutomationKeyMeta>) : {};
    return {
      active: true,
      prefix: parsed.prefix || "eb_live_...",
      createdAt: parsed.createdAt,
      createdByEmail: parsed.createdByEmail,
    };
  } catch {
    return { active: true, prefix: "eb_live_..." };
  }
}

export async function generateAutomationApiKey(adminEmail: string): Promise<{
  apiKey: string;
  meta: AutomationKeyMeta;
}> {
  const apiKey = `eb_live_${randomBytes(24).toString("base64url")}`;
  const hash = sha256Hex(apiKey);
  const meta: AutomationKeyMeta = {
    active: true,
    prefix: `${apiKey.slice(0, 14)}••••${apiKey.slice(-4)}`,
    createdAt: new Date().toISOString(),
    createdByEmail: adminEmail,
  };

  await Promise.all([
    db.setting.upsert({
      where: { key: KEY_HASH_SETTING },
      create: { key: KEY_HASH_SETTING, value: hash },
      update: { value: hash },
    }),
    db.setting.upsert({
      where: { key: KEY_META_SETTING },
      create: { key: KEY_META_SETTING, value: JSON.stringify(meta) },
      update: { value: JSON.stringify(meta) },
    }),
  ]);

  invalidateSettingCache(KEY_HASH_SETTING);
  invalidateSettingCache(KEY_META_SETTING);

  return { apiKey, meta };
}

export async function revokeAutomationApiKey(): Promise<void> {
  await db.setting.deleteMany({
    where: { key: { in: [KEY_HASH_SETTING, KEY_META_SETTING] } },
  });
  invalidateSettingCache(KEY_HASH_SETTING);
  invalidateSettingCache(KEY_META_SETTING);
}

export type AutomationAuthResult =
  | { ok: true; mode: "API_KEY" | "ADMIN_SESSION"; actorEmail: string }
  | { ok: false; error: string };

function extractToken(req: NextRequest): string | null {
  const auth = req.headers.get("authorization") || "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    const token = auth.slice(7).trim();
    if (token) return token;
  }
  const xKey = (req.headers.get("x-api-key") || "").trim();
  return xKey || null;
}

export async function authenticateAutomationRequest(
  req: NextRequest
): Promise<AutomationAuthResult> {
  const token = extractToken(req);

  if (token) {
    const incomingHash = sha256Hex(token);

    // 1. فحص المفتاح المخزّن في قاعدة البيانات (بعد التجزئة الآمنة)
    const storedHash = await getSettingCached(KEY_HASH_SETTING);
    if (storedHash && safeHexEqual(incomingHash, storedHash)) {
      const meta = await getAutomationKeyMeta();
      return {
        ok: true,
        mode: "API_KEY",
        actorEmail: meta.createdByEmail || "automation-api",
      };
    }

    // 2. دعم مفتاح اختياري من متغيرات البيئة إن وُجد
    const envKey = (process.env.PLATFORM_AUTOMATION_API_KEY || "").trim();
    if (envKey && safeHexEqual(incomingHash, sha256Hex(envKey))) {
      return {
        ok: true,
        mode: "API_KEY",
        actorEmail: "env-automation-api",
      };
    }

    return { ok: false, error: "مفتاح الربط (API Key) غير صحيح أو تم إلغاؤه" };
  }

  // 3. السماح أيضًا للمشرف المسجّل دخوله في المتصفح باختبار الـ API مباشرة
  const user = await getCurrentUser();
  if (user && isAdminRole(user.role) && canUser(user, MODULES.WORKSHOPS, "manage")) {
    return {
      ok: true,
      mode: "ADMIN_SESSION",
      actorEmail: user.email,
    };
  }

  return {
    ok: false,
    error: "مطلوب مفتاح ربط عبر Authorization: Bearer <API_KEY>",
  };
}
