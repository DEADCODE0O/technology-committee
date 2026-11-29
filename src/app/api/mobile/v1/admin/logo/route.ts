import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import { requireMobileAdmin } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

let cachedLogo: Buffer | null = null;

export async function GET(req: NextRequest) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;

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
      },
    });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}
