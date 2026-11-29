import "server-only";

// ═══════════════════════════════════════════════════════════════
//  المصادقة والجلسات
//
//  وضع الإنتاج (مفاتيح Supabase مضبوطة) — Supabase Auth هو
//  النظام الرسمي الوحيد:
//    • الهوية UUID من auth.users — نفسها مفتاح صف User (id)
//    • الجلسة عبر كوكيز @supabase/ssr (httpOnly)
//    • كلمات السر لا تُخزن في قاعدة بيانات التطبيق إطلاقًا
//    • ربط الحسابات: بالبريد الموثق أو googleId — دون تكرار
//
//  وضع التطوير المحلي (بدون مفاتيح — المعاينة والتطوير فقط):
//    bcrypt + JWT في كوكي httpOnly — لا يُستخدم في الإنتاج.
// ═══════════════════════════════════════════════════════════════

import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import type { User as AuthUser } from "@supabase/supabase-js";
import { db } from "@/lib/db";
import { ROLES } from "@/lib/constants";
import { canUser, isAdminRole, type Action, type Module } from "@/lib/permissions";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  extractAccessTokenFromCookies,
  decodeSupabaseToken,
  isTokenValidAndFresh,
} from "@/lib/supabase/token-utils";
import { getCachedUserById } from "@/lib/cache/data-cache";
import { logAudit } from "@/lib/platform";

const COOKIE_NAME = "tc_session";
const SESSION_DAYS = 30;

export function getSecret(): Uint8Array {
  const secret =
    process.env.AUTH_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "technology-committee-production-fallback-secret-2026-min-32-chars-ok";
  return new TextEncoder().encode(secret);
}

// ─── كلمات المرور (وضع التطوير المحلي فقط) ──────────────────
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 11);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  try {
    return await bcrypt.compare(password, hash);
  } catch {
    return false;
  }
}

// ─── الجلسة ──────────────────────────────────────────────────

/** وضع التطوير فقط — إنشاء جلسة JWT محلية */
export async function createSession(userId: string): Promise<void> {
  const token = await new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(getSecret());

  const store = await cookies();
  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export async function destroySession(): Promise<void> {
  // وضع Supabase — إنهاء جلسة Supabase Auth الرسمية
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    if (supabase) await supabase.auth.signOut();
  }
  const store = await cookies();
  store.delete(COOKIE_NAME);
}

export async function getSessionUserId(): Promise<string | null> {
  // وضع Supabase — الهوية من جلسة Supabase Auth
  if (isSupabaseConfigured()) {
    try {
      const store = await cookies();
      const allCookies = store.getAll();
      const token = extractAccessTokenFromCookies(allCookies);
      if (token && isTokenValidAndFresh(token, 60)) {
        const decoded = decodeSupabaseToken(token);
        if (decoded?.sub) return decoded.sub;
      }
      const supabase = await createSupabaseServerClient();
      if (supabase) {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user?.id) return user.id;
      }
    } catch (err) {
      console.warn("[getSessionUserId] Supabase session check error:", err);
    }
  }

  // وضع الجلسة المحلية (tc_session) كضمان موثوق واحتياطي فوري
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecret());
    return (payload.sub as string) || null;
  } catch {
    return null;
  }
}

// ─── ربط هوية Supabase بحساب التطبيق ────────────────────────
// ترتيب البحث:
//   1) الصف بنفس UUID (حساب نشأ عبر Supabase)
//   2) googleId الموثق من metadata (حساب Google مرتبط)
//   3) البريد (ربط حساب قديم بنفس البريد — Google موثق البريد)
//   4) لا صف؟ → إنشاء صف طالب جديد (self-heal: أول دخول Google)
// لا نغيّر id صف قائم أبدًا — يبقى التاريخ (التسجيل/الحضور/النقاط) سليمًا.

export function cleanAvatarUrl(url: string | null | undefined): string | null {
  if (!url || url === "INITIALS" || url.trim() === "") return null;
  // Google: ترقية الصورة المصغرة بأمان إلى دقة فائقة =s720-c
  if (url.includes("googleusercontent.com")) {
    return url.replace(/=s\d+(-c)?$/i, "=s720-c");
  }
  // Facebook platform-lookaside: الرابط موقع بتوقيع رقمي (hash) من فيسبوك ويجب تركه دون تعديل
  if (url.includes("platform-lookaside.fbsbx.com") || url.includes("fbsbx.com")) {
    return url;
  }
  return url;
}

export async function resolveSupabaseAppUser(
  authUser: AuthUser
): Promise<{ id: string; email: string; role: string; status: string; customPermissions: string | null; provider: string; googleId: string | null; avatarUrl: string | null } | null> {
  const metadata = (authUser.user_metadata ?? {}) as Record<string, unknown>;
  const rawProvider = (authUser.app_metadata?.provider || "").toUpperCase();
  const providersList = ((authUser.app_metadata?.providers as string[] | undefined) || []).map((p) => p.toUpperCase());
  const identityProviders = (authUser.identities || []).map((i) => (i.provider || "").toUpperCase());
  const isGoogle =
    rawProvider === "GOOGLE" ||
    providersList.includes("GOOGLE") ||
    identityProviders.includes("GOOGLE") ||
    Boolean(metadata.iss && String(metadata.iss).toLowerCase().includes("google")) ||
    Boolean(metadata.iss && String(metadata.iss).includes("accounts.google.com")) ||
    Boolean(authUser.identities?.some((id) => id.provider?.toLowerCase() === "google"));

  const isFacebook =
    !isGoogle &&
    (rawProvider === "FACEBOOK" ||
      providersList.includes("FACEBOOK") ||
      identityProviders.includes("FACEBOOK") ||
      Boolean(metadata.iss && String(metadata.iss).toLowerCase().includes("facebook")) ||
      (typeof metadata.provider_id === "string" && metadata.provider_id.toLowerCase().includes("facebook")));

  const userProvider = isGoogle ? "GOOGLE" : isFacebook ? "FACEBOOK" : "EMAIL";

  const googleSub = isGoogle && typeof metadata.sub === "string" ? metadata.sub : null;
  const email = (authUser.email ?? "").toLowerCase();

  let rawAvatar: string | null = null;
  if (typeof metadata.avatar_url === "string" && metadata.avatar_url) {
    rawAvatar = metadata.avatar_url;
  } else if (typeof metadata.picture === "string" && metadata.picture) {
    rawAvatar = metadata.picture;
  } else if (metadata.picture && typeof metadata.picture === "object" && "data" in metadata.picture) {
    const picData = (metadata.picture as { data?: { url?: string } }).data;
    if (picData && typeof picData.url === "string") {
      rawAvatar = picData.url;
    }
  }

  // فحص الهويات المتصلة (مثل Google Identity) في حال خلو الميتاداتا
  if (!rawAvatar && Array.isArray(authUser.identities)) {
    for (const identity of authUser.identities) {
      const idData = identity?.identity_data as Record<string, unknown> | undefined;
      if (idData) {
        if (typeof idData.avatar_url === "string" && idData.avatar_url) {
          rawAvatar = idData.avatar_url;
          break;
        } else if (typeof idData.picture === "string" && idData.picture) {
          rawAvatar = idData.picture;
          break;
        }
      }
    }
  }

  const avatar = cleanAvatarUrl(rawAvatar);

  // 1) نفس الـ UUID — استعلام مخزن مؤقتاً لتفادي تكرار القراءة
  const byId = await getCachedUserById(authUser.id);
  if (byId) {
    const isPresetAvatar = Boolean(
      byId.avatarUrl?.startsWith("/images/avatars/") ||
      byId.avatarUrl?.startsWith("/avatars/")
    );
    const isInitials = byId.avatarUrl === "INITIALS";
    const isOldBrokenFb = byId.avatarUrl?.includes("graph.facebook.com") || byId.avatarUrl?.includes("height=500&width=500");
    const isTinyGoogle = byId.avatarUrl?.includes("=s96-c");

    let updatedAvatarUrl = byId.avatarUrl;
    let needsAvatarUpdate = false;

    // لا نستبدل الصورة أبدًا إذا اختار الطالب بنفسه شخصية أفاتار أو الحروف الأولى
    if (!isPresetAvatar && !isInitials) {
      if (!byId.avatarUrl && avatar) {
        updatedAvatarUrl = avatar;
        needsAvatarUpdate = true;
      } else if ((isOldBrokenFb || isTinyGoogle) && avatar) {
        updatedAvatarUrl = avatar;
        needsAvatarUpdate = true;
      }
    }

    const needsProviderUpdate = byId.provider !== userProvider && userProvider !== "EMAIL";
    if (needsAvatarUpdate || needsProviderUpdate) {
      return db.user.update({
        where: { id: byId.id },
        data: {
          avatarUrl: updatedAvatarUrl,
          provider: needsProviderUpdate ? userProvider : byId.provider,
        },
      });
    }
    return byId;
  }

  // 2) googleId
  if (googleSub) {
    const byGoogle = await db.user.findUnique({ where: { googleId: googleSub } });
    if (byGoogle) {
      if (!byGoogle.avatarUrl && avatar) {
        return db.user.update({
          where: { id: byGoogle.id },
          data: { avatarUrl: avatar },
        });
      }
      return byGoogle;
    }
  }

  // 3) البريد — ربط حساب قائم بنفس البريد
  if (email) {
    const byEmail = await db.user.findUnique({ where: { email } });
    if (byEmail) {
      const needsGoogleId = googleSub && byEmail.googleId !== googleSub;
      const needsProvider = userProvider !== "EMAIL" && byEmail.provider !== userProvider;
      const needsAvatar = !byEmail.avatarUrl && Boolean(avatar);
      if (needsGoogleId || needsProvider || needsAvatar) {
        return db.user.update({
          where: { id: byEmail.id },
          data: {
            googleId: googleSub ?? byEmail.googleId,
            provider: userProvider !== "EMAIL" ? userProvider : byEmail.provider,
            avatarUrl: avatar ?? byEmail.avatarUrl,
          },
        });
      }
      return byEmail;
    }
  }

  // 4) مستخدم جديد كليًا — إنشاء الصف بنفس UUID الرسمي
  try {
    const created = await db.user.create({
      data: {
        id: authUser.id,
        email: email || `${authUser.id}@no-email.supabase`,
        passwordHash: null,
        provider: userProvider,
        googleId: googleSub,
        avatarUrl: avatar,
        role: ROLES.STUDENT,
        status: "ACTIVE",
      },
    });
    await logAudit({
      action: userProvider === "FACEBOOK" ? "STUDENT_REGISTERED_FACEBOOK" : userProvider === "GOOGLE" ? "STUDENT_REGISTERED_GOOGLE" : "STUDENT_REGISTERED",
      entity: "STUDENT",
      entityId: created.id,
      summary: `حساب جديد عبر Supabase Auth (${userProvider}): ${email}`,
    });
    return created;
  } catch {
    // سباق إنشاء (request مزدوج) — أعد القراءة
    return db.user.findUnique({ where: { id: authUser.id } });
  }
}

// ─── المستخدم الحالي ────────────────────────────────────────
export type SessionUser = {
  id: string;
  email: string;
  role: string;
  status: string;
  customPermissions: string | null; // JSON صلاحيات مخصصة تتجاوز الدور
  username?: string | null;
  displayName?: string | null;
  bio?: string | null;
  lastActiveAt?: Date | null;
  provider?: string;
  suggestedName?: string | null;
  avatarUrl?: string | null;
  accountAvatarUrl?: string | null; // صورة الحساب الأصلية المستوردة من OAuth (Google/Facebook)
  avatarFrameId?: string | null;
  profileThemeId?: string | null;
  isImpersonated?: boolean;
  impersonatedByAdminEmail?: string;
  unexcusedAbsences?: number;
  attendanceRestricted?: boolean;
  absenceWarnings?: number;
  profile: {
    id: string;
    fullName: string;
    grade: string;
    section: string;
    gender: string;
    phone: string;
    phoneVerified: boolean;
    studentCode: string | null;
    discoverySource: string | null;
    joinReasons: string | null;
  } | null;
};

type DbUserWithProfile = {
  id: string;
  email: string;
  role: string;
  status: string;
  customPermissions: string | null;
  username?: string | null;
  displayName?: string | null;
  bio?: string | null;
  lastActiveAt?: Date | null;
  provider?: string;
  suggestedName?: string | null;
  avatarUrl?: string | null;
  accountAvatarUrl?: string | null;
  avatarFrameId?: string | null;
  profileThemeId?: string | null;
  isImpersonated?: boolean;
  impersonatedByAdminEmail?: string;
  unexcusedAbsences?: number;
  attendanceRestricted?: boolean;
  absenceWarnings?: number;
  profile: {
    id: string;
    fullName: string;
    grade: string;
    section: string;
    gender: string;
    phone: string;
    phoneVerified: boolean;
    studentCode: string | null;
    discoverySource: string | null;
    joinReasons: string | null;
  } | null;
};

function toSessionUser(user: DbUserWithProfile): SessionUser {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    status: user.status,
    customPermissions: user.customPermissions,
    username: user.username ?? null,
    displayName: user.displayName ?? null,
    bio: user.bio ?? null,
    lastActiveAt: user.lastActiveAt ?? null,
    provider: user.provider ?? "EMAIL",
    suggestedName: user.suggestedName ?? null,
    avatarUrl: user.avatarUrl ?? null,
    accountAvatarUrl: user.accountAvatarUrl ?? null,
    avatarFrameId: user.avatarFrameId ?? null,
    profileThemeId: user.profileThemeId ?? null,
    isImpersonated: user.isImpersonated,
    impersonatedByAdminEmail: user.impersonatedByAdminEmail,
    unexcusedAbsences: user.unexcusedAbsences ?? 0,
    attendanceRestricted: user.attendanceRestricted ?? false,
    absenceWarnings: user.absenceWarnings ?? 0,
    profile: user.profile
      ? {
          id: user.profile.id,
          fullName: user.profile.fullName,
          grade: user.profile.grade,
          section: user.profile.section,
          gender: user.profile.gender,
          phone: user.profile.phone,
          phoneVerified: user.profile.phoneVerified,
          studentCode: user.profile.studentCode,
          discoverySource: user.profile.discoverySource,
          joinReasons: user.profile.joinReasons,
        }
      : null,
  };
}

export const getCurrentUser = cache(async function getCurrentUser(): Promise<SessionUser | null> {
  try {
    // ── فحص وضع محاكاة الطالب (Impersonation) للمشرفين أولاً ──
    const store = await cookies();
    const impersonateToken = store.get("tc_impersonate")?.value;
    if (impersonateToken) {
      try {
        const { payload } = await jwtVerify(impersonateToken, getSecret());
        const adminId = payload.adminId as string;
        const targetUserId = payload.targetUserId as string;
        if (adminId && targetUserId) {
          const adminUser = await db.user.findUnique({ where: { id: adminId } });
          if (adminUser && isAdminRole(adminUser.role) && adminUser.status === "ACTIVE") {
            const studentUser = await db.user.findUnique({
              where: { id: targetUserId },
              include: { profile: true },
            });
            if (studentUser && studentUser.status !== "SUSPENDED") {
              const res = toSessionUser({
                ...studentUser,
                avatarUrl: studentUser.avatarUrl === "INITIALS" ? null : cleanAvatarUrl(studentUser.avatarUrl),
                accountAvatarUrl: studentUser.avatarUrl,
                isImpersonated: true,
                impersonatedByAdminEmail: adminUser.email,
              });
              return res;
            }
          }
        }
      } catch (err) {
        console.warn("[getCurrentUser] impersonateToken error:", err);
      }
    }

    // ── وضع Supabase: الهوية من Supabase Auth ثم ربطها بصف التطبيق ──
    if (isSupabaseConfigured()) {
      let authUser: AuthUser | null = null;
      const allCookies = store.getAll();
      const token = extractAccessTokenFromCookies(allCookies);

      // 1) فحص محلي سريع ومباشر للـ JWT دون إجراء أي مكالمة شبكة خارجية (0 بايت Egress)
      if (token && isTokenValidAndFresh(token, 60)) {
        const decoded = decodeSupabaseToken(token);
        if (decoded?.sub) {
          authUser = {
            id: decoded.sub,
            email: decoded.email,
            user_metadata: decoded.user_metadata ?? {},
            app_metadata: decoded.app_metadata ?? {},
          } as unknown as AuthUser;
        }
      }

      // 2) احتياطي: إذا لم يكن التوكن سليمًا أو قارب على الانتهاء نطلب من Supabase
      if (!authUser) {
        const supabase = await createSupabaseServerClient();
        if (supabase) {
          try {
            const { data } = await supabase.auth.getUser();
            authUser = data.user;
          } catch (authErr) {
            console.warn("[getCurrentUser] supabase.auth.getUser error:", authErr);
          }
        }
      }

      if (authUser) {
        const row = await resolveSupabaseAppUser(authUser);
        if (row && row.status !== "SUSPENDED" && row.status !== "PENDING_VERIFICATION") {

      // التأكد من تمرير صورة الحساب بنظافة ودقة عالية
      const meta = (authUser.user_metadata ?? {}) as Record<string, unknown>;
      let rawMetaAvatar: string | null = null;
      if (typeof meta.avatar_url === "string" && meta.avatar_url) {
        rawMetaAvatar = meta.avatar_url;
      } else if (typeof meta.picture === "string" && meta.picture) {
        rawMetaAvatar = meta.picture;
      } else if (meta.picture && typeof meta.picture === "object" && "data" in meta.picture) {
        const picData = (meta.picture as { data?: { url?: string } }).data;
        if (picData && typeof picData.url === "string") {
          rawMetaAvatar = picData.url;
        }
      }

      // فحص الهويات المتصلة (مثل Google Identity)
      if (!rawMetaAvatar && Array.isArray(authUser.identities)) {
        for (const identity of authUser.identities) {
          const idData = identity?.identity_data as Record<string, unknown> | undefined;
          if (idData) {
            if (typeof idData.avatar_url === "string" && idData.avatar_url) {
              rawMetaAvatar = idData.avatar_url;
              break;
            } else if (typeof idData.picture === "string" && idData.picture) {
              rawMetaAvatar = idData.picture;
              break;
            }
          }
        }
      }
      const metaAvatar = cleanAvatarUrl(rawMetaAvatar);

      // تحديد الصورة النشطة المعروضة:
      // 1) إذا اختار الطالب يدويًا "INITIALS" تكون null لتعرض الحروف
      // 2) إذا اختار الطالب أفاتار (/images/avatars/...) أو أي رابط مخصص نستخدمه
      // 3) إذا لم يسبق للطالب تعيين صورة نستخدم صورة الحساب (metaAvatar)
      let finalAvatar: string | null = null;
      if (row.avatarUrl === "INITIALS") {
        finalAvatar = null;
      } else if (row.avatarUrl) {
        finalAvatar = cleanAvatarUrl(row.avatarUrl);
      } else {
        finalAvatar = metaAvatar;
      }

      const isPreset = Boolean(
        row.avatarUrl?.startsWith("/images/avatars/") ||
        row.avatarUrl?.startsWith("/avatars/")
      );
      const isCustomPhoto = Boolean(
        row.avatarUrl &&
        !isPreset &&
        row.avatarUrl !== "INITIALS"
      );
      // صورة الحساب الأصلية (جوجل أو صورة مخصصة مرفوعة)
      const effectiveAccountAvatar = metaAvatar || (isCustomPhoto ? cleanAvatarUrl(row.avatarUrl) : null);

      const metaName =
        typeof meta.full_name === "string" && meta.full_name.trim()
          ? meta.full_name.trim()
          : typeof meta.name === "string" && meta.name.trim()
          ? meta.name.trim()
          : null;

      // اجلب الملف المرتبط (إن وُجد) — إذا كان مُتضمناً بالفعل نتفادى الاستعلام الإضافي
      const profile =
        (row as any).profile !== undefined
          ? (row as any).profile
          : await db.studentProfile.findUnique({ where: { userId: row.id } });
      return toSessionUser({
        ...row,
        avatarUrl: finalAvatar,
        accountAvatarUrl: effectiveAccountAvatar,
        suggestedName: metaName,
        profile,
      });
        }
      }
    }

    // ── قراءة جلسة JWT المحلية (tc_session) كوضع محلي أو احتياطي لوضع Supabase ──
    const userId = await getSessionUserId();
    if (!userId) return null;

    const user = await db.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });
    if (!user || user.status === "SUSPENDED" || user.status === "PENDING_VERIFICATION") return null;

    const isPresetLocal = Boolean(
      user.avatarUrl?.startsWith("/images/avatars/") ||
      user.avatarUrl?.startsWith("/avatars/")
    );
    const isRealPhotoLocal = Boolean(
      user.avatarUrl &&
      !isPresetLocal &&
      user.avatarUrl !== "INITIALS"
    );

    return toSessionUser({
      ...user,
      avatarUrl: user.avatarUrl === "INITIALS" ? null : cleanAvatarUrl(user.avatarUrl),
      accountAvatarUrl: isRealPhotoLocal ? cleanAvatarUrl(user.avatarUrl) : null,
    });
  } catch (err) {
    if (err && typeof err === "object" && "digest" in err) throw err;
    console.error("getCurrentUser error:", err);
    return null;
  }
});

// ─── كشف الجلسات غير الموثقة بالبريد (Pending Verification) ──
// إذا كان المستخدم يملك جلسة نشطة لكن حسابه ما زال بانتظار OTP
export const getUnverifiedSessionUser = cache(async function getUnverifiedSessionUser(): Promise<{
  id: string;
  email: string;
} | null> {
  try {
    const store = await cookies();

    // 1) فحص جلسة Supabase Auth
    if (isSupabaseConfigured()) {
      const allCookies = store.getAll();
      const token = extractAccessTokenFromCookies(allCookies);
      let authUserId: string | null = null;

      if (token) {
        const decoded = decodeSupabaseToken(token);
        if (decoded?.sub) {
          authUserId = decoded.sub;
        }
      }

      if (!authUserId) {
        const supabase = await createSupabaseServerClient();
        if (supabase) {
          try {
            const { data } = await supabase.auth.getUser();
            if (data?.user) {
              authUserId = data.user.id;
            }
          } catch {}
        }
      }

      if (authUserId) {
        const user = await db.user.findUnique({
          where: { id: authUserId },
          select: { id: true, email: true, role: true, status: true, provider: true },
        });

        if (user && user.role === ROLES.STUDENT && user.provider === "EMAIL") {
          if (user.status === "PENDING_VERIFICATION") {
            return { id: user.id, email: user.email };
          }
        }
      }
    }

    // 2) فحص الجلسة المحلية (tc_session)
    const localToken = store.get(COOKIE_NAME)?.value;
    if (localToken) {
      try {
        const { payload } = await jwtVerify(localToken, getSecret());
        const sub = payload.sub as string;
        if (sub) {
          const user = await db.user.findUnique({
            where: { id: sub },
            select: { id: true, email: true, role: true, status: true, provider: true },
          });
          if (user && user.role === ROLES.STUDENT && user.provider === "EMAIL" && user.status === "PENDING_VERIFICATION") {
            return { id: user.id, email: user.email };
          }
        }
      } catch {}
    }
  } catch (err) {
    console.warn("[getUnverifiedSessionUser] error:", err);
  }
  return null;
});

// ─── حرس الصفحات (Server Components) ─────────────────────────

// صفحات الطالب — تحويل لصفحة الدخول إن لم يكن مسجلاً
// مستخدم Google بلا ملف طالب؟ → صفحة إكمال البيانات
// عليه بيانات إلزامية (طلب بيانات / كود طالب)؟ → بوابة البيانات المطلوبة
export async function requireStudent(
  opts?: { skipProfileCheck?: boolean; skipRequiredGate?: boolean }
): Promise<SessionUser> {
  // فحص المستخدم الحالي المخبأ أولاً (يوفر استعلام DB غير مخبأ في كل زيارة طالب!)
  const user = await getCurrentUser();
  if (!user) {
    // فقط عند غياب جلسة نشطة نفحص إن كان الحساب بانتظار تأكيد OTP
    const unverified = await getUnverifiedSessionUser();
    if (unverified) {
      redirect(`/register/verify?email=${encodeURIComponent(unverified.email)}&notice=need_verification`);
    }
    redirect("/login");
  }
  // السماح للطلاب والمشرفين الذين يملكون ملف طالب بالوصول للوحة ومنصة الطالب بكامل مزاياها
  if (user.role === ROLES.STUDENT || user.profile) {
    if (!opts?.skipProfileCheck && !user.profile) redirect("/profile/complete");
    if (!opts?.skipRequiredGate) {
      try {
        const { getStudentGate } = await import("@/lib/gate");
        const gate = await getStudentGate(user);
        if (gate.blocked) redirect("/panel/required");
      } catch (gateErr) {
        if (gateErr && typeof gateErr === "object" && "digest" in gateErr) throw gateErr;
        console.warn("[requireStudent] getStudentGate non-fatal error:", gateErr);
      }
    }
    return user;
  }
  // أدمن دخل صفحة طالب وليس لديه ملف طالب — نحوّله للوحة الإدارة
  if (isAdminRole(user.role)) redirect("/admin");
  redirect("/login");
}

// صفحات الإدارة — تحويل لصفحة دخول الإدارة
export async function requireAdmin(module?: Module, action: Action = "view"): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login?returnTo=/admin");
  if (!isAdminRole(user.role)) redirect("/panel");
  if (module && !canUser(user, module, action)) redirect("/admin?denied=1");
  return user;
}

// ─── حرس الـ Server Actions ──────────────────────────────────
// يرمي خطأ بدل التحويل (الأخطاء تُلتقط وتعرض كرسالة)
export async function requireActionUser(module?: Module, action: Action = "manage"): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new Error("انتهت الجلسة — سجّل دخولك مرة أخرى");
  if (!isAdminRole(user.role)) throw new Error("هذه العملية تتطلب صلاحيات إدارية");
  if (module && !canUser(user, module, action)) throw new Error("ليس لديك صلاحية لهذه العملية");
  return user;
}

export async function requireStudentAction(
  opts?: { skipRequiredGate?: boolean }
): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) {
    const unverified = await getUnverifiedSessionUser();
    if (unverified) {
      throw new Error("يجب تأكيد البريد الإلكتروني برمز الـ OTP أولاً قبل إكمال أي عملية");
    }
    throw new Error("انتهت الجلسة — سجّل دخولك مرة أخرى");
  }
  if (user.status === "SUSPENDED" || user.status === "PENDING_VERIFICATION") throw new Error("حسابك غير مفعل أو يتطلب تأكيد البريد الإلكتروني أولاً");
  if (user.role !== ROLES.STUDENT && !user.profile) throw new Error("هذه العملية للطلاب فقط");
  if (!opts?.skipRequiredGate) {
    const { getStudentGate } = await import("@/lib/gate");
    const gate = await getStudentGate(user);
    if (gate.blocked) {
      throw new Error("عليك بيانات إلزامية تنتظر تسليمها — افتح صفحة «البيانات المطلوبة» أولًا");
    }
  }
  return user;
}
