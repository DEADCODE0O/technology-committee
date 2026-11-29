import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { jsonErr, jsonOk, requireMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const user = auth.user;

  const polls = await db.demandPoll.findMany({
    where: { status: "ACTIVE" },
    orderBy: { createdAt: "desc" },
    take: 15,
    include: { votes: { select: { userId: true, optionId: true } } },
  });

  return jsonOk({
    polls: polls.map((p) => {
      let options: Array<{ id: string; label: string }> = [];
      try {
        options = JSON.parse(p.options);
      } catch {}
      const totalVotes = p.votes.length;
      const myVote = p.votes.find((v) => v.userId === user.id)?.optionId ?? null;
      return {
        id: p.id,
        title: p.title,
        description: p.description,
        totalVotes,
        myOptionId: myVote,
        options: options.map((o) => {
          const count = p.votes.filter((v) => v.optionId === o.id).length;
          return {
            id: o.id,
            label: o.label,
            votes: count,
            percent: totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0,
          };
        }),
      };
    }),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const user = auth.user;

  try {
    const body = (await req.json()) as { pollId?: string; optionId?: string };
    if (!body.pollId || !body.optionId) return jsonErr("بيانات التصويت ناقصة", 400);

    await db.demandPollVote.upsert({
      where: { pollId_userId: { pollId: body.pollId, userId: user.id } },
      create: { pollId: body.pollId, userId: user.id, optionId: body.optionId },
      update: { optionId: body.optionId },
    });
    return jsonOk({ message: "تم تسجيل صوتك بنجاح!" });
  } catch (err) {
    return jsonErr(err instanceof Error ? err.message : "تعذّر تسجيل التصويت", 500);
  }
}
