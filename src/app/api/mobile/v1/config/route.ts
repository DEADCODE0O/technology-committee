import { jsonOk, loadMobileAppConfig } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const config = await loadMobileAppConfig();
  return jsonOk({ config });
}
