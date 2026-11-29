import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({ ok: false, error: "تم إيقاف خدمة المحادثات لتحسين أداء المنصة" }, { status: 410 });
}

export async function POST() {
  return NextResponse.json({ ok: false, error: "تم إيقاف خدمة المحادثات لتحسين أداء المنصة" }, { status: 410 });
}
