import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { jsonOk, requireMobileAdmin } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;

  const [admins, logs] = await Promise.all([
    db.user.findMany({
      where: { role: { not: "STUDENT" } },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
        displayName: true,
        avatarUrl: true,
        createdAt: true,
      },
    }),
    db.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 60,
    }),
  ]);

  return jsonOk({
    admins: admins.map((a) => ({
      id: a.id,
      email: a.email,
      name: a.displayName || a.email.split("@")[0],
      role: a.role,
      status: a.status,
      avatarUrl: a.avatarUrl,
      createdAt: a.createdAt.toISOString(),
    })),
    logs: logs.map((l) => ({
      id: l.id,
      actorEmail: l.actorEmail,
      action: l.action,
      entity: l.entity,
      summary: l.summary,
      success: l.success,
      createdAt: l.createdAt.toISOString(),
    })),
  });
}
