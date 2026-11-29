import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import {
  DEFAULT_MOBILE_CONFIG,
  loadMobileAppConfig,
  MOBILE_CONFIG_SETTING_KEY,
  jsonErr,
  jsonOk,
  requireMobileAdmin,
  type MobileAppConfig,
} from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;
  const config = await loadMobileAppConfig();
  return jsonOk({ config });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as Partial<MobileAppConfig>;
    const current = await loadMobileAppConfig();
    const validTabs = ["home", "activities", "tasks", "leaderboard", "profile"];
    const nextTabs = Array.isArray(body.enabledStudentTabs)
      ? body.enabledStudentTabs.filter((t) => validTabs.includes(t))
      : current.enabledStudentTabs;

    const updated: MobileAppConfig = {
      ...DEFAULT_MOBILE_CONFIG,
      ...current,
      ...(typeof body.appName === "string" && body.appName.trim()
        ? { appName: body.appName.trim() }
        : {}),
      ...(typeof body.announcementBanner === "string"
        ? { announcementBanner: body.announcementBanner.trim() }
        : {}),
      ...(typeof body.maintenanceMode === "boolean"
        ? { maintenanceMode: body.maintenanceMode }
        : {}),
      enabledStudentTabs: nextTabs.length > 0 ? nextTabs : ["home", "profile"],
    };

    await db.setting.upsert({
      where: { key: MOBILE_CONFIG_SETTING_KEY },
      create: { key: MOBILE_CONFIG_SETTING_KEY, value: JSON.stringify(updated) },
      update: { value: JSON.stringify(updated) },
    });

    return jsonOk({ config: updated, message: "تم تحديث إعدادات تطبيق الطلاب فورًا!" });
  } catch (err) {
    return jsonErr(err instanceof Error ? err.message : "تعذّر حفظ الإعدادات", 500);
  }
}
