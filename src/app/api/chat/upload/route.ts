import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json({ ok: false, error: "تم إيقاف رفع وسائط المحادثات" }, { status: 410 });
}
