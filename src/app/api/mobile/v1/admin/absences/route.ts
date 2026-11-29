import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { normalizePhone } from "@/lib/validation";
import { jsonOk, requireMobileAdmin } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;

  const now = new Date();
  const [absentRecords, activeBlocks] = await Promise.all([
    db.attendance.findMany({
      where: { present: false },
      orderBy: { createdAt: "desc" },
      take: 400,
      include: {
        registration: {
          select: {
            id: true,
            userId: true,
            fullName: true,
            phone: true,
            grade: true,
            section: true,
            source: true,
          },
        },
        session: {
          select: {
            id: true,
            title: true,
            startsAt: true,
            activity: { select: { title: true } },
          },
        },
      },
    }),
    db.registrationBlock.findMany({
      where: {
        active: true,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
  ]);

  const blockedPhones = new Set(activeBlocks.map((b) => b.phone).filter(Boolean));
  const blockedUsers = new Set(activeBlocks.map((b) => b.userId).filter(Boolean));

  const radarMap = new Map<
    string,
    {
      key: string;
      userId: string | null;
      phone: string | null;
      fullName: string;
      grade: string | null;
      section: string | null;
      absencesCount: number;
      lastSessionTitle: string;
      lastMissedAt: string;
      isBlocked: boolean;
    }
  >();

  for (const a of absentRecords) {
    const r = a.registration;
    const normPhone = r.phone ? normalizePhone(r.phone) : null;
    const key = r.userId || normPhone || r.fullName;
    const sessionTitle = a.session
      ? `${a.session.activity.title} — ${a.session.title}`
      : "ورشة سابقة";
    const missedAt = (a.markedAt || a.createdAt).toISOString();

    const existing = radarMap.get(key);
    if (existing) {
      existing.absencesCount++;
    } else {
      radarMap.set(key, {
        key,
        userId: r.userId,
        phone: normPhone,
        fullName: r.fullName,
        grade: r.grade,
        section: r.section,
        absencesCount: 1,
        lastSessionTitle: sessionTitle,
        lastMissedAt: missedAt,
        isBlocked: Boolean(
          (r.userId && blockedUsers.has(r.userId)) ||
            (normPhone && blockedPhones.has(normPhone))
        ),
      });
    }
  }

  const noShows = Array.from(radarMap.values()).sort(
    (a, b) => b.absencesCount - a.absencesCount
  );

  return jsonOk({
    noShows,
    blocks: activeBlocks.map((b) => ({
      id: b.id,
      userId: b.userId,
      phone: b.phone,
      fullName: b.fullName,
      reason: b.reason,
      mode: b.mode,
      expiresAt: b.expiresAt?.toISOString() ?? null,
      createdAt: b.createdAt.toISOString(),
    })),
  });
}
