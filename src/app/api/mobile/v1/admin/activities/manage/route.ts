import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { jsonErr, jsonOk, requireMobileAdmin } from "@/lib/mobile-auth";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;

  const body = (await req.json().catch(() => ({}))) as {
    id?: string;
    title?: string;
    description?: string;
    type?: string;
    presenter?: string;
    image?: string;
    imageBase64?: string;
    publish?: string;
    whatsappUrl?: string;
    telegramUrl?: string;
    deleteId?: string;
  };

  if (body.deleteId) {
    await db.activity.delete({ where: { id: body.deleteId } });
    return jsonOk({ message: "تم حذف النشاط" });
  }

  let finalImage = (body.image || "").trim() || null;

  if (body.imageBase64 && body.imageBase64.length > 100) {
    const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (supaUrl && serviceKey) {
      try {
        const clean = body.imageBase64.replace(/^data:image\/\w+;base64,/, "");
        const buf = Buffer.from(clean, "base64");
        const supa = createClient(supaUrl, serviceKey);
        const path = `workshops/cover_${Date.now()}.jpg`;
        const { error } = await supa.storage.from("uploads").upload(path, buf, {
          contentType: "image/jpeg",
          upsert: true,
        });
        if (!error) {
          const { data } = supa.storage.from("uploads").getPublicUrl(path);
          finalImage = data.publicUrl;
        }
      } catch {
        // ignore upload error, fallback to existing image
      }
    }
  }

  if (body.id) {
    const updated = await db.activity.update({
      where: { id: body.id },
      data: {
        ...(body.title ? { title: body.title.trim() } : {}),
        ...(body.description ? { description: body.description.trim() } : {}),
        ...(body.type ? { type: body.type } : {}),
        ...(body.presenter !== undefined ? { presenter: body.presenter.trim() || null } : {}),
        ...(finalImage !== null ? { image: finalImage } : {}),
        ...(body.publish ? { publish: body.publish } : {}),
        ...(body.whatsappUrl !== undefined ? { whatsappUrl: body.whatsappUrl.trim() || null } : {}),
        ...(body.telegramUrl !== undefined ? { telegramUrl: body.telegramUrl.trim() || null } : {}),
      },
    });
    return jsonOk({ activity: updated, message: "تم تحديث بيانات النشاط والصورة ✅" });
  }

  const title = (body.title || "").trim();
  if (!title) return jsonErr("أدخل عنوان النشاط", 400);

  const created = await db.activity.create({
    data: {
      title,
      description: (body.description || title).trim(),
      type: body.type || "WORKSHOP",
      presenter: (body.presenter || "").trim() || null,
      image: finalImage,
      publish: body.publish || "PUBLISHED",
      whatsappUrl: (body.whatsappUrl || "").trim() || null,
      telegramUrl: (body.telegramUrl || "").trim() || null,
    },
  });

  return jsonOk({ activity: created, message: "تم إنشاء النشاط بنجاح ✅" });
}
