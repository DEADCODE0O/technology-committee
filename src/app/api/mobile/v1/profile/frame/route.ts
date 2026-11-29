import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getAvatarFrame, isFrameUnlocked } from "@/lib/avatar-frames";
import { getStudentProgress } from "@/lib/progress";
import { purgeCacheTag } from "@/lib/cache/data-cache";
import { jsonErr, jsonOk, requireMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const user = auth.user;

  try {
    const body = (await req.json()) as { frameId?: string | null };
    const frameId = body.frameId ? body.frameId.trim() : null;

    if (frameId) {
      const frame = getAvatarFrame(frameId);
      if (!frame) return jsonErr("الإطار المطلوب غير موجود", 404);
      const progress = await getStudentProgress(user.id).catch(() => ({ level: 1 }));
      if (!isFrameUnlocked(frame, progress.level, true)) {
        return jsonErr(`هذا الإطار يتطلب الوصول إلى المستوى ${frame.requiredLevel}`, 403);
      }
    }

    await db.user.update({
      where: { id: user.id },
      data: { avatarFrameId: frameId },
    });

    purgeCacheTag(`user-${user.id}`);
    purgeCacheTag("leaderboard");

    return jsonOk({
      avatarFrameId: frameId,
      message: frameId ? "تم تثبيت الإطار الملكي بنجاح ✨" : "تم العودة للوضع البسيط بدون إطار",
    });
  } catch (err) {
    return jsonErr(err instanceof Error ? err.message : "تعذّر تحديث الإطار", 500);
  }
}
