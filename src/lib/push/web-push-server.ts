import "server-only";
import * as webpush from "web-push";
import { db } from "@/lib/db";

const VAPID_PUBLIC_SETTING = "web_push_vapid_public";
const VAPID_PRIVATE_SETTING = "web_push_vapid_private";

let cachedKeys: { publicKey: string; privateKey: string } | null = null;

/**
 * يضمن وجود مفاتيح VAPID مجانية دائمة (تُقرأ من env أو تُولَّد مرة واحدة تلقائيًا وتُحفظ في Setting).
 */
export async function ensureVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  if (cachedKeys) return cachedKeys;

  const envPub = (process.env.VAPID_PUBLIC_KEY || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "").trim();
  const envPriv = (process.env.VAPID_PRIVATE_KEY || "").trim();
  if (envPub && envPriv) {
    cachedKeys = { publicKey: envPub, privateKey: envPriv };
    return cachedKeys;
  }

  const rows = await db.setting.findMany({
    where: { key: { in: [VAPID_PUBLIC_SETTING, VAPID_PRIVATE_SETTING] } },
  });
  const pubRow = rows.find((r) => r.key === VAPID_PUBLIC_SETTING);
  const privRow = rows.find((r) => r.key === VAPID_PRIVATE_SETTING);

  if (pubRow?.value && privRow?.value) {
    cachedKeys = { publicKey: pubRow.value, privateKey: privRow.value };
    return cachedKeys;
  }

  const generated = webpush.generateVAPIDKeys();
  await Promise.all([
    db.setting.upsert({
      where: { key: VAPID_PUBLIC_SETTING },
      create: { key: VAPID_PUBLIC_SETTING, value: generated.publicKey },
      update: { value: generated.publicKey },
    }),
    db.setting.upsert({
      where: { key: VAPID_PRIVATE_SETTING },
      create: { key: VAPID_PRIVATE_SETTING, value: generated.privateKey },
      update: { value: generated.privateKey },
    }),
  ]);
  cachedKeys = generated;
  return generated;
}

export interface PushBroadcastInput {
  title: string;
  body: string;
  url?: string;
  image?: string | null;
  userIds?: string[];
}

export async function sendPushBroadcast(input: PushBroadcastInput): Promise<{
  sent: number;
  failed: number;
  cleaned: number;
}> {
  const keys = await ensureVapidKeys();
  webpush.setVapidDetails(
    "mailto:notifications@end-and-beginning.vercel.app",
    keys.publicKey,
    keys.privateKey
  );

  const where: Record<string, unknown> = { platform: "WEB" };
  if (input.userIds && input.userIds.length > 0) {
    where.userId = { in: input.userIds };
  }

  const subs = await db.pushSubscription.findMany({
    where,
    take: 5000,
  });

  const payload = JSON.stringify({
    title: input.title,
    body: input.body,
    url: input.url || "/notifications",
    image: input.image || undefined,
    tag: `spark-${Date.now()}`,
  });

  let sent = 0;
  let failed = 0;
  const deadIds: string[] = [];

  const batchSize = 25;
  for (let i = 0; i < subs.length; i += batchSize) {
    const chunk = subs.slice(i, i + batchSize);
    await Promise.all(
      chunk.map(async (s) => {
        if (!s.p256dh || !s.auth) {
          deadIds.push(s.id);
          return;
        }
        try {
          await webpush.sendNotification(
            {
              endpoint: s.endpoint,
              keys: { p256dh: s.p256dh, auth: s.auth },
            },
            payload,
            { TTL: 86400, timeout: 8000 }
          );
          sent++;
        } catch (err: unknown) {
          failed++;
          const statusCode =
            typeof err === "object" && err !== null && "statusCode" in err
              ? Number((err as { statusCode?: number }).statusCode)
              : 0;
          if (statusCode === 404 || statusCode === 410) {
            deadIds.push(s.id);
          }
        }
      })
    );
  }

  if (deadIds.length > 0) {
    await db.pushSubscription.deleteMany({ where: { id: { in: deadIds } } }).catch(() => {});
  }

  return { sent, failed, cleaned: deadIds.length };
}

/**
 * تذكيرات يومية ذكية تعمل تلقائيًا داخل Vercel Cron المجاني
 */
export async function runAutomatedPushReminders(): Promise<{
  sessionRemindersSent: number;
  engagementSent: number;
}> {
  const now = new Date();
  const in24h = new Date(now.getTime() + 24 * 3600 * 1000);

  // 1. تذكير المسجلين في جلسات تبدأ خلال 24 ساعة
  const upcomingSessions = await db.session.findMany({
    where: {
      status: "SCHEDULED",
      startsAt: { gte: now, lte: in24h },
    },
    include: {
      activity: { select: { title: true } },
      registrations: {
        where: { status: "REGISTERED", userId: { not: null } },
        select: { userId: true },
      },
    },
    take: 10,
  });

  let sessionRemindersSent = 0;
  for (const s of upcomingSessions) {
    const userIds = s.registrations
      .map((r) => r.userId)
      .filter((id): id is string => Boolean(id));
    if (userIds.length === 0) continue;
    const res = await sendPushBroadcast({
      title: `⏰ تذكير بموعد «${s.activity.title}»`,
      body: `جلسة «${s.title}» قريبة جدًا${s.location ? ` في ${s.location}` : ""} — لا تنسَ مسح كود QR الحضور!`,
      url: `/sessions/${s.id}`,
      userIds,
    });
    sessionRemindersSent += res.sent;
  }

  // 2. تذكير دوري لطيف (الأحد والأربعاء فقط) عند وجود ورش مفتوحة للتسجيل
  let engagementSent = 0;
  const day = now.getDay();
  if (day === 0 || day === 3) {
    const openSession = await db.session.findFirst({
      where: {
        status: "SCHEDULED",
        registrationOpen: true,
        startsAt: { gt: now },
        activity: { publish: "PUBLISHED" },
      },
      include: { activity: { select: { title: true, id: true } } },
      orderBy: { startsAt: "asc" },
    });
    if (openSession) {
      const res = await sendPushBroadcast({
        title: "🔥 ورش مفتوحة للتسجيل الآن!",
        body: `لا تفوّت «${openSession.activity.title}» — افتح التطبيق واحجز مقعدك قبل اكتمال العدد.`,
        url: `/activities/${openSession.activity.id}`,
      });
      engagementSent = res.sent;
    }
  }

  return { sessionRemindersSent, engagementSent };
}
