import { NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import { getCurrentUser } from "@/lib/auth";
import { isAdminRole } from "@/lib/permissions";

// ═══════════════════════════════════════════════════════════════
//  GET /api/admin/doc-logo — الشعار الرسمي المطبوع للمستندات
//  محمي للإدارة فقط (403 لغير الإداريين) فلا يظهر أبدًا للطلاب أو الزوار
// ═══════════════════════════════════════════════════════════════

let cachedLogo: Buffer | null = null;

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role)) {
    return new NextResponse(null, { status: 403 });
  }

  try {
    if (!cachedLogo) {
      const logoPath = path.join(process.cwd(), "src", "assets", "official-committee-logo.png");
      cachedLogo = await readFile(logoPath);
    }
    return new NextResponse(new Uint8Array(cachedLogo), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "private, max-age=86400",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}
