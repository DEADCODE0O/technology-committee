import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { jsonErr, jsonOk, requireMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const me = auth.user;

  const [requests, myResponses] = await Promise.all([
    db.dataRequest.findMany({
      where: { status: "OPEN" },
      orderBy: [{ mandatory: "desc" }, { createdAt: "desc" }],
      take: 30,
    }),
    db.dataResponse.findMany({
      where: { userId: me.id },
    }),
  ]);

  const respMap = new Map(myResponses.map((r) => [r.requestId, r]));

  const items = requests.map((r) => {
    let fields: unknown[] = [];
    try {
      fields = JSON.parse(r.fields);
    } catch {
      fields = [];
    }
    const existing = respMap.get(r.id);
    let savedAnswers: Record<string, string> = {};
    if (existing) {
      try {
        savedAnswers = JSON.parse(existing.answers);
      } catch {
        savedAnswers = {};
      }
    }
    return {
      id: r.id,
      title: r.title,
      description: r.description,
      mandatory: r.mandatory,
      deadline: r.deadline?.toISOString() ?? null,
      fields,
      submitted: Boolean(existing),
      submittedAt: existing?.submittedAt.toISOString() ?? null,
      answers: savedAnswers,
    };
  });

  return jsonOk({ requests: items });
}

export async function POST(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const me = auth.user;

  const body = (await req.json().catch(() => ({}))) as {
    requestId?: string;
    answers?: Record<string, string>;
  };
  if (!body.requestId || !body.answers) {
    return jsonErr("بيانات الطلب غير مكتملة", 400);
  }

  const reqDoc = await db.dataRequest.findUnique({ where: { id: body.requestId } });
  if (!reqDoc || reqDoc.status !== "OPEN") {
    return jsonErr("الطلب غير متاح أو تم إغلاقه", 404);
  }

  await db.dataResponse.upsert({
    where: { requestId_userId: { requestId: body.requestId, userId: me.id } },
    update: { answers: JSON.stringify(body.answers) },
    create: {
      requestId: body.requestId,
      userId: me.id,
      answers: JSON.stringify(body.answers),
    },
  });

  return jsonOk({ message: "تم إرسال بياناتك بنجاح ✅" });
}
