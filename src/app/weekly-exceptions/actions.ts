"use server";

import { requireAdmin } from "@/lib/require-admin";
import { isValidYmd, overlappingWeeks, weekStartForDate } from "@/lib/calendar";
import { getParticipation, listParticipations } from "@/lib/data";
import { requireOperationPeriod } from "@/lib/operation-periods-server";
import { revalidatePath } from "next/cache";

import { createSupabaseAdmin } from "@/lib/supabase-server";

export type WeeklyExceptionActionState = {
  ok: boolean;
  message: string;
  submittedAt: number;
};

function success(message: string): WeeklyExceptionActionState {
  return { ok: true, message, submittedAt: Date.now() };
}

function failure(message: string): WeeklyExceptionActionState {
  return { ok: false, message, submittedAt: Date.now() };
}

function getErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) {
      return message;
    }
  }

  return fallback;
}

function revalidateWeeklyPages() {
  revalidatePath("/");
  revalidatePath("/members");
  revalidatePath("/workouts");
  revalidatePath("/workout-records");
  revalidatePath("/weekly-exceptions");
  revalidatePath("/penalty-documents");
}

async function requirePeriodWeek(formData: FormData, weekStart: string) {
  const period = await requireOperationPeriod(formData);
  if (!overlappingWeeks(period.startsAt, period.endsAt).includes(weekStart)) {
    throw new Error("선택한 반기에 해당하는 주차를 선택해 주세요.");
  }
  return period;
}

async function requirePeriodMember(formData: FormData, memberId: string, weekStart: string) {
  const period = await requirePeriodWeek(formData, weekStart);
  if (!await getParticipation(memberId, period.year, period.half)) {
    throw new Error("선택한 반기에 등록된 회원만 제외 처리할 수 있습니다.");
  }
}

export async function upsertWeeklyExceptionAction(
  _prevState: WeeklyExceptionActionState,
  formData: FormData,
): Promise<WeeklyExceptionActionState> {
  try {
    await requireAdmin();
    const memberId = String(formData.get("member_id") ?? "").trim();
    const weekStart = String(formData.get("week_start") ?? "").trim();
    const reason = String(formData.get("reason") ?? "").trim();

    if (!memberId || !isValidYmd(weekStart) || weekStartForDate(weekStart) !== weekStart) {
      return failure("회원과 주차는 필수입니다.");
    }

    if (memberId === "all") {
      const period = await requirePeriodWeek(formData, weekStart);
      const participations = await listParticipations(period.year, period.half);
      const memberIds = [...new Set(participations.map(participation => participation.member_id))];
      if (!memberIds.length) {
        return failure("선택한 반기에 등록된 회원이 없습니다.");
      }

      const { data, error } = await createSupabaseAdmin().from("weekly_exceptions").upsert(
        memberIds.map(id => ({ member_id: id, week_start: weekStart, reason: reason || null })),
        { onConflict: "member_id,week_start", ignoreDuplicates: true },
      ).select("member_id");
      if (error) throw error;

      revalidateWeeklyPages();
      const count = data?.length ?? 0;
      return success(count > 0
        ? `${count}명을 선택한 주차의 진행 체크에서 제외했습니다.`
        : "모든 회원이 이미 제외 처리되어 있습니다.");
    }

    await requirePeriodMember(formData, memberId, weekStart);
    const supabase = createSupabaseAdmin();
    const { error } = await supabase.from("weekly_exceptions").upsert(
      {
        member_id: memberId,
        week_start: weekStart,
        reason: reason || null,
      },
      {
        onConflict: "member_id,week_start",
      },
    );

    if (error) {
      throw error;
    }

    revalidateWeeklyPages();
    return success("해당 회원을 선택한 주차의 진행 체크에서 제외했습니다.");
  } catch (error) {
    return failure(getErrorMessage(error, "주간 제외 처리 중 오류가 발생했습니다."));
  }
}

export async function deleteWeeklyExceptionAction(
  _prevState: WeeklyExceptionActionState,
  formData: FormData,
): Promise<WeeklyExceptionActionState> {
  try {
    await requireAdmin();
    const memberId = String(formData.get("member_id") ?? "").trim();
    const weekStart = String(formData.get("week_start") ?? "").trim();

    if (!memberId || !isValidYmd(weekStart) || weekStartForDate(weekStart) !== weekStart) {
      return failure("해제 대상 정보가 부족합니다.");
    }

    await requirePeriodMember(formData, memberId, weekStart);
    const supabase = createSupabaseAdmin();
    const { error } = await supabase
      .from("weekly_exceptions")
      .delete()
      .eq("member_id", memberId)
      .eq("week_start", weekStart);

    if (error) {
      throw error;
    }

    revalidateWeeklyPages();
    return success("주간 제외 처리를 해제했습니다.");
  } catch (error) {
    return failure(getErrorMessage(error, "주간 제외 해제 중 오류가 발생했습니다."));
  }
}
