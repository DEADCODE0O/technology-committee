import { NextRequest } from "next/server";
import { quickCreateWorkshopCore, type QuickWorkshopInput } from "@/lib/automation/operations";
import { jsonErr, jsonOk, requireMobileAdmin } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as QuickWorkshopInput;
    const created = await quickCreateWorkshopCore(body);
    return jsonOk({ workshop: created }, 201);
  } catch (err) {
    return jsonErr(err instanceof Error ? err.message : "تعذّر إنشاء الورشة", 400);
  }
}
