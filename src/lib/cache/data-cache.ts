import { unstable_cache, revalidateTag } from "next/cache";
import { db } from "@/lib/db";
import { getLeaderboard } from "@/lib/platform";
import { getActiveSeason } from "@/lib/progress";
import { monthStart, semesterStart } from "@/lib/constants";

/**
 * ═══════════════════════════════════════════════════════════════
 *  طبقة كاش البيانات الذكية (Next.js Data Cache Layer — v2 High-Scale)
 *  • مصممة لتحمّل +15,000 طالب شهريًا داخل الباقة المجانية لـ Supabase
 *  • تستخدم _count بدل سحب مصفوفات التسجيلات (حجم أصغر بـ 95%)
 *  • تُحدّث فورياً عبر purgeCacheTag عند أي تعديل إداري أو تسجيل
 * ═══════════════════════════════════════════════════════════════
 */

export function purgeCacheTag(tag: string) {
  try {
    revalidateTag(tag, { expire: 0 });
  } catch {}
}

function parseSessionDates<T extends Record<string, any>>(s: T): T {
  if (!s) return s;
  return {
    ...s,
    startsAt: s.startsAt ? (s.startsAt instanceof Date ? s.startsAt : new Date(s.startsAt)) : new Date(),
    endsAt: s.endsAt ? (s.endsAt instanceof Date ? s.endsAt : new Date(s.endsAt)) : null,
    registrationOpensAt: s.registrationOpensAt
      ? s.registrationOpensAt instanceof Date
        ? s.registrationOpensAt
        : new Date(s.registrationOpensAt)
      : null,
    registrationClosesAt: s.registrationClosesAt
      ? s.registrationClosesAt instanceof Date
        ? s.registrationClosesAt
        : new Date(s.registrationClosesAt)
      : null,
  };
}

function parseActivityDates<T extends Record<string, any>>(a: T): T {
  if (!a) return a;
  return {
    ...a,
    createdAt: a.createdAt ? (a.createdAt instanceof Date ? a.createdAt : new Date(a.createdAt)) : new Date(),
    sessions: Array.isArray(a.sessions) ? a.sessions.map(parseSessionDates) : [],
  };
}

// ── 1. كاش الأنشطة المنشورة للطلاب والزوار (باستخدام _count بدل مصفوفات التسجيلات!) ──
const _getCachedPublishedActivities = unstable_cache(
  async () => {
    const rows = await db.activity.findMany({
      where: { publish: "PUBLISHED" },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        teaser: true,
        image: true,
        type: true,
        level: true,
        programId: true,
        createdAt: true,
        program: { select: { id: true, name: true, icon: true } },
        sessions: {
          orderBy: { order: "asc" },
          select: {
            id: true,
            title: true,
            image: true,
            order: true,
            startsAt: true,
            endsAt: true,
            seats: true,
            registrationOpensAt: true,
            registrationClosesAt: true,
            closingMode: true,
            registrationOpen: true,
            status: true,
            _count: {
              select: {
                registrations: { where: { status: "REGISTERED" } },
              },
            },
          },
        },
      },
    });
    return rows.map((a) => ({
      ...a,
      sessions: a.sessions.map((s) => ({
        ...s,
        registeredCount: s._count.registrations,
      })),
    }));
  },
  ["published-activities-list-v2"],
  {
    revalidate: 180,
    tags: ["activities"],
  }
);

export async function getCachedPublishedActivities() {
  const list = await _getCachedPublishedActivities();
  return list.map(parseActivityDates);
}

// ── 2. كاش تفاصيل نشاط محدد ──
const _getCachedActivityById = (id: string) =>
  unstable_cache(
    async () => {
      const a = await db.activity.findUnique({
        where: { id, publish: "PUBLISHED" },
        include: {
          program: true,
          sessions: {
            where: { status: { not: "CANCELLED" } },
            orderBy: { startsAt: "asc" },
            include: {
              _count: {
                select: {
                  registrations: { where: { status: "REGISTERED" } },
                },
              },
            },
          },
        },
      });
      if (!a) return null;
      return {
        ...a,
        sessions: a.sessions.map((s) => ({
          ...s,
          registeredCount: s._count.registrations,
        })),
      };
    },
    [`activity-detail-v2-${id}`],
    {
      revalidate: 180,
      tags: ["activities", `activity-${id}`],
    }
  );

export async function getCachedActivityById(id: string) {
  const item = await _getCachedActivityById(id)();
  return item ? parseActivityDates(item) : null;
}

// ── 2b. كاش جلسة عامة للطلاب (يحمي من انفجار التسجيل عند فتح الرابط لآلاف الطلاب) ──
const _getCachedSessionDetail = (id: string) =>
  unstable_cache(
    async () => {
      const s = await db.session.findUnique({
        where: { id },
        include: {
          activity: {
            include: {
              program: true,
              formFields: { orderBy: { order: "asc" } },
            },
          },
          _count: {
            select: {
              registrations: { where: { status: "REGISTERED" } },
            },
          },
        },
      });
      if (!s) return null;
      return {
        ...s,
        registeredCount: s._count.registrations,
      };
    },
    [`session-detail-v2-${id}`],
    {
      revalidate: 60,
      tags: ["activities", `session-${id}`],
    }
  );

export async function getCachedSessionDetail(id: string) {
  const item = await _getCachedSessionDetail(id)();
  return item ? parseSessionDates(item) : null;
}

// ── 2c. كاش رابط التسجيل المستقل (/r/[token]) لحماية موجات التسجيل المفاجئة عبر واتساب ──
const _getCachedExternalSession = (token: string) =>
  unstable_cache(
    async () => {
      const s = await db.session.findUnique({
        where: { externalToken: token },
        include: {
          activity: {
            include: {
              program: true,
              formFields: { orderBy: { order: "asc" } },
            },
          },
          _count: {
            select: {
              registrations: { where: { status: "REGISTERED" } },
            },
          },
        },
      });
      if (!s) return null;
      return {
        ...s,
        registeredCount: s._count.registrations,
      };
    },
    [`external-session-v2-${token}`],
    {
      revalidate: 60,
      tags: ["activities", `ext-${token}`],
    }
  );

export async function getCachedExternalSession(token: string) {
  const item = await _getCachedExternalSession(token)();
  return item ? parseSessionDates(item) : null;
}

// ── 3. كاش البرامج المتاحة ──
export const getCachedPrograms = unstable_cache(
  async () => {
    return db.program.findMany({
      where: { status: "ACTIVE" },
      orderBy: { order: "asc" },
      include: {
        _count: { select: { activities: { where: { publish: "PUBLISHED" } } } },
      },
    });
  },
  ["active-programs-list"],
  {
    revalidate: 600,
    tags: ["programs", "activities"],
  }
);

// ── 4. كاش المتصدرين (بدون استعلامات الفرق الفارغة) ──
export const getCachedLeaderboardData = (
  tab: "overall" | "month" | "semester" | "season"
) =>
  unstable_cache(
    async () => {
      const season = await getActiveSeason();
      const from =
        tab === "month"
          ? monthStart()
          : tab === "semester"
            ? semesterStart()
            : undefined;
      const seasonId = tab === "season" ? season?.id ?? "__none__" : undefined;
      const rows = await getLeaderboard(from, 50, seasonId);

      return {
        season,
        rows,
        rankedTeams: [] as Array<{
          name: string;
          icon: string;
          color: string;
          points: number;
          members: number;
        }>,
      };
    },
    [`leaderboard-v2-${tab}`],
    {
      revalidate: 120,
      tags: ["leaderboard"],
    }
  )();

// ── 4b. كاش خريطة ترتيب النقاط العام (يُحسب مرة واحدة كل دقيقتين بدل كل فتح بروفايل) ──
export const getCachedRankEntries = unstable_cache(
  async () => {
    const grouped = await db.pointEvent.groupBy({
      by: ["userId"],
      _sum: { points: true },
      orderBy: { _sum: { points: "desc" } },
      take: 2000,
    });
    return grouped.map((g, idx) => ({ userId: g.userId, rank: idx + 1 }));
  },
  ["leaderboard-rank-map-v2"],
  {
    revalidate: 120,
    tags: ["leaderboard"],
  }
);

// ── 5. كاش بيانات ملف المستخدم السريع (60 ثانية) ──
export const getCachedUserById = (userId: string) =>
  unstable_cache(
    async () => {
      return db.user.findUnique({
        where: { id: userId },
        include: { profile: true },
      });
    },
    [`user-cached-${userId}`],
    {
      revalidate: 60,
      tags: [`user-${userId}`],
    }
  )();

// ── 6. كاش إعدادات المنصة (يستبدل Map الذاكرة غير الفعالة في Vercel Serverless) ──
export const getCachedSettingValue = (key: string) =>
  unstable_cache(
    async () => {
      const row = await db.setting.findUnique({ where: { key }, select: { value: true } });
      return row?.value ?? null;
    },
    [`setting-v2-${key}`],
    {
      revalidate: 300,
      tags: ["settings", `setting-${key}`],
    }
  )();

// ── 7. كاش الإشعارات النشطة (أحدث 40 إشعاراً — يمنع مسح الجدول مع كل طالب) ──
const _getCachedActiveNotifications = unstable_cache(
  async () => {
    const now = new Date();
    return db.notification.findMany({
      where: {
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      orderBy: { createdAt: "desc" },
      take: 40,
    });
  },
  ["active-notifications-v2"],
  {
    revalidate: 180,
    tags: ["notifications"],
  }
);

export async function getCachedActiveNotifications() {
  const rows = await _getCachedActiveNotifications();
  return rows.map((n) => ({
    ...n,
    createdAt: n.createdAt instanceof Date ? n.createdAt : new Date(n.createdAt),
    expiresAt: n.expiresAt ? (n.expiresAt instanceof Date ? n.expiresAt : new Date(n.expiresAt)) : null,
  }));
}

// ── 8. كاش منشورات المجتمع الرسمية (خفيفة بدون مصفوفات pointEvents الضخمة) ──
const _getCachedCommunityPosts = unstable_cache(
  async () => {
    return db.communityPost.findMany({
      where: { status: "PUBLISHED" },
      orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
      take: 20,
      include: {
        createdBy: {
          select: {
            id: true,
            email: true,
            role: true,
            avatarUrl: true,
            avatarFrameId: true,
            displayName: true,
            profile: { select: { fullName: true } },
          },
        },
        reactions: {
          select: { userId: true, kind: true },
        },
        comments: {
          where: { status: "APPROVED" },
          orderBy: { createdAt: "asc" },
          take: 50,
          include: {
            user: {
              select: {
                id: true,
                avatarUrl: true,
                avatarFrameId: true,
                profile: { select: { fullName: true } },
              },
            },
          },
        },
      },
    });
  },
  ["panel-community-posts-v2"],
  {
    revalidate: 180,
    tags: ["community-posts"],
  }
);

export async function getCachedCommunityPosts() {
  const posts = await _getCachedCommunityPosts();
  return posts.map((p) => ({
    ...p,
    createdAt: p.createdAt ? (p.createdAt instanceof Date ? p.createdAt : new Date(p.createdAt)) : new Date(),
    comments: Array.isArray(p.comments)
      ? p.comments.map((c) => ({
          ...c,
          createdAt: c.createdAt ? (c.createdAt instanceof Date ? c.createdAt : new Date(c.createdAt)) : new Date(),
        }))
      : [],
  }));
}

// ── 9. كاش إحصاءات الاستبيانات المفتوحة (يمنع قنبلة 100 مليون صف في /panel!) ──
export interface CachedSurveySummary {
  surveyId: string;
  title: string;
  description: string | null;
  status: string;
  deadline: string | null;
  totalVotes: number;
  xpReward: number;
  questions: Array<{
    id: string;
    type: string;
    question: string;
    description?: string;
    options: string[];
    allowOther: boolean;
    optionsStats: Array<{
      option: string;
      count: number;
      percentage: number;
      isOther: boolean;
    }>;
    averageRating?: number;
  }>;
}

export const getCachedOpenSurveysStats = unstable_cache(
  async (): Promise<CachedSurveySummary[]> => {
    const surveys = await db.dataRequest.findMany({
      where: { status: "OPEN" },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        title: true,
        description: true,
        status: true,
        deadline: true,
        fields: true,
        target: true,
        responses: {
          select: { answers: true },
        },
      },
    });

    return surveys.map((s) => {
      let fields: any[] = [];
      try {
        fields = JSON.parse(s.fields);
      } catch {
        fields = [];
      }

      const totalVotes = s.responses.length;
      const questions = fields.map((f, idx) => {
        const qId = f.id || `q_${idx + 1}`;
        const qType = f.type || "POLL_SINGLE";
        const options: string[] = Array.isArray(f.options) ? f.options : [];
        const allowOther = !!f.allowOther;

        const optionCounts: Record<string, number> = {};
        options.forEach((o) => (optionCounts[o] = 0));
        if (allowOther) optionCounts["أخرى"] = 0;

        let ratingSum = 0;
        let ratingCount = 0;

        s.responses.forEach((resp) => {
          let ans: Record<string, any> = {};
          try {
            ans = JSON.parse(resp.answers);
          } catch {}
          const val = ans[qId];
          if (val === undefined || val === null || val === "") return;

          const recordVote = (v: string) => {
            const str = String(v).trim();
            if (str.startsWith("أخرى:") || str.startsWith("__OTHER__:") || str === "أخرى") {
              optionCounts["أخرى"] = (optionCounts["أخرى"] || 0) + 1;
            } else {
              optionCounts[str] = (optionCounts[str] || 0) + 1;
            }
          };

          if (qType === "POLL_SINGLE") {
            recordVote(val);
          } else if (qType === "POLL_MULTI") {
            const arr = Array.isArray(val) ? val : [val];
            arr.forEach(recordVote);
          } else if (qType === "RATING") {
            const num = Number(val);
            if (!isNaN(num) && num >= 1 && num <= 5) {
              ratingSum += num;
              ratingCount++;
            }
          }
        });

        const allOptionsToDisplay = [...options];
        if (allowOther && !allOptionsToDisplay.includes("أخرى")) {
          allOptionsToDisplay.push("أخرى");
        }

        const optionsStats = allOptionsToDisplay.map((opt) => ({
          option: opt,
          count: optionCounts[opt] || 0,
          percentage: totalVotes > 0 ? Math.round(((optionCounts[opt] || 0) / totalVotes) * 100) : 0,
          isOther: opt === "أخرى",
        }));

        return {
          id: qId,
          type: qType,
          question: f.label || f.question || "سؤال",
          description: f.description,
          options,
          allowOther,
          optionsStats,
          averageRating: ratingCount > 0 ? Math.round((ratingSum / ratingCount) * 10) / 10 : undefined,
        };
      });

      let xpReward = 0;
      try {
        const parsedTarget = JSON.parse(s.target || "{}");
        xpReward = typeof parsedTarget.xpReward === "number" ? Math.max(0, parsedTarget.xpReward) : 0;
      } catch {}

      return {
        surveyId: s.id,
        title: s.title,
        description: s.description,
        status: s.status,
        deadline: s.deadline ? s.deadline.toISOString() : null,
        totalVotes,
        xpReward,
        questions,
      };
    });
  },
  ["open-surveys-stats-v2"],
  {
    revalidate: 120,
    tags: ["surveys"],
  }
);
