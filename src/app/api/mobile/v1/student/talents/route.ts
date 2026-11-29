import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { jsonOk, requireMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;

  const talents = await db.talent.findMany({
    where: { status: "VERIFIED" },
    orderBy: [{ featured: "desc" }, { createdAt: "desc" }],
    take: 40,
    include: {
      user: {
        select: {
          avatarUrl: true,
          avatarFrameId: true,
          profile: { select: { fullName: true, grade: true, section: true } },
        },
      },
    },
  });

  return jsonOk({
    talents: talents.map((t) => ({
      id: t.id,
      personName: t.personName || t.user?.profile?.fullName || "موهبة طلابية",
      grade: t.personGrade || t.user?.profile?.grade || null,
      section: t.personSection || t.user?.profile?.section || null,
      category: t.category,
      name: t.customName || t.name,
      description: t.description,
      imageUrl: t.imageUrl || t.user?.avatarUrl || null,
      featured: t.featured,
    })),
  });
}
