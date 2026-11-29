import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { db } from "@/lib/db";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getSecret, resolveSupabaseAppUser } from "@/lib/auth";
import { isAdminRole } from "@/lib/permissions";
import type { StudentProfile, User } from "@prisma/client";

export type MobileAuthUser = User & { profile: StudentProfile | null };

export function jsonOk<T extends Record<string, unknown>>(data: T, status = 200) {
  return NextResponse.json({ ok: true, ...data }, { status });
}

export function jsonErr(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

export function extractBearerToken(req: NextRequest): string | null {
  const header = req.headers.get("authorization") || req.headers.get("Authorization") || "";
  if (!header.toLowerCase().startsWith("bearer ")) return null;
  const token = header.slice(7).trim();
  return token.length > 10 ? token : null;
}

export async function getMobileUser(req: NextRequest): Promise<MobileAuthUser | null> {
  const token = extractBearerToken(req);
  if (!token) return null;

  // 1) Official Supabase Auth JWT verification via service role
  const adminClient = getSupabaseAdmin();
  if (adminClient) {
    try {
      const { data, error } = await adminClient.auth.getUser(token);
      if (!error && data?.user) {
        const resolved = await resolveSupabaseAppUser(data.user);
        if (resolved?.id) {
          const full = await db.user.findUnique({
            where: { id: resolved.id },
            include: { profile: true },
          });
          if (full && full.status !== "SUSPENDED") return full;
        }
      }
    } catch {
      // Fall through to local JWT check
    }
  }

  // 2) Fallback local JWT verification (dev/test tokens)
  try {
    const { payload } = await jwtVerify(token, getSecret());
    const userId = typeof payload.sub === "string" ? payload.sub : null;
    if (!userId) return null;
    const full = await db.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });
    if (full && full.status !== "SUSPENDED") return full;
  } catch {
    return null;
  }

  return null;
}

export async function requireMobileUser(
  req: NextRequest
): Promise<{ user: MobileAuthUser; error?: undefined } | { user?: undefined; error: NextResponse }> {
  const user = await getMobileUser(req);
  if (!user) {
    return { error: jsonErr("انتهت الجلسة أو يلزم تسجيل الدخول", 401) };
  }
  return { user };
}

export async function requireMobileAdmin(
  req: NextRequest
): Promise<{ user: MobileAuthUser; error?: undefined } | { user?: undefined; error: NextResponse }> {
  const user = await getMobileUser(req);
  if (!user) {
    return { error: jsonErr("يلزم تسجيل الدخول بحساب إداري", 401) };
  }
  if (!isAdminRole(user.role)) {
    return { error: jsonErr("هذه الصلاحية مخصصة لحسابات الإدارة فقط — غير مسموح لحسابات الطلاب", 403) };
  }
  return { user };
}

export const MOBILE_CONFIG_SETTING_KEY = "mobile_app_config_v1";

export interface MobileAppConfig {
  appName: string;
  studentVersion: string;
  adminVersion: string;
  enabledStudentTabs: string[];
  announcementBanner: string;
  maintenanceMode: boolean;
  externalBaseUrl: string;
}

export const DEFAULT_MOBILE_CONFIG: MobileAppConfig = {
  appName: "النهاية والبداية",
  studentVersion: "2.0.0",
  adminVersion: "2.0.0",
  enabledStudentTabs: ["home", "activities", "tasks", "leaderboard", "profile"],
  announcementBanner: "",
  maintenanceMode: false,
  externalBaseUrl: (
    process.env.NEXT_PUBLIC_EXTERNAL_REG_URL || "https://k9m4x2v8q7.vercel.app"
  ).replace(/\/+$/, ""),
};

export async function loadMobileAppConfig(): Promise<MobileAppConfig> {
  try {
    const row = await db.setting.findUnique({ where: { key: MOBILE_CONFIG_SETTING_KEY } });
    if (!row?.value) return DEFAULT_MOBILE_CONFIG;
    const parsed = JSON.parse(row.value) as Partial<MobileAppConfig>;
    return {
      ...DEFAULT_MOBILE_CONFIG,
      ...parsed,
      enabledStudentTabs:
        Array.isArray(parsed.enabledStudentTabs) && parsed.enabledStudentTabs.length > 0
          ? parsed.enabledStudentTabs
          : DEFAULT_MOBILE_CONFIG.enabledStudentTabs,
    };
  } catch {
    return DEFAULT_MOBILE_CONFIG;
  }
}
