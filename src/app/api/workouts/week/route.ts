import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/require-admin";
import { isValidYmd, weekStartForDate } from "@/lib/calendar";
import { getWorkoutWeekData } from "@/lib/data";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  // /api is excluded by the proxy matcher, so authenticate this read explicitly.
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ message: "운영진 로그인이 필요합니다. 다시 로그인해 주세요." }, { status: 401, headers });
  }
  const week = new URL(request.url).searchParams.get("week") ?? "";
  if (!isValidYmd(week) || weekStartForDate(week) !== week) {
    return NextResponse.json({ message: "올바른 주차를 선택해 주세요." }, { status: 400, headers });
  }
  try {
    return NextResponse.json(await getWorkoutWeekData(week), { headers });
  } catch {
    return NextResponse.json({ message: "회차와 제외 정보를 불러오지 못했습니다. 다시 확인해 주세요." }, { status: 503, headers });
  }
}
