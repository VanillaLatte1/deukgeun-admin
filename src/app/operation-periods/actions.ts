"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/require-admin";
import { createSupabaseAdmin } from "@/lib/supabase-server";
import { parseOperationPeriod } from "@/lib/operation-period";

export type OperationPeriodState = {ok: boolean; message: string; submittedAt: number; year?: number; half?: "1" | "2"};

export async function saveOperationPeriodAction(_state: OperationPeriodState, form: FormData): Promise<OperationPeriodState> {
  try {
    await requireAdmin();
    const payload = parseOperationPeriod(form);
    const revision = String(form.get("revision") ?? "");
    const client = createSupabaseAdmin();
    const overlap = await client.from("operation_periods").select("year,half").lte("starts_at", payload.ends_at).gte("ends_at", payload.starts_at);
    if (overlap.error) throw overlap.error;
    if (overlap.data?.some(p => p.year !== payload.year || p.half !== payload.half)) throw new Error("다른 운영 기간과 날짜가 겹칩니다. 시작일과 종료일을 확인하세요.");
    if (revision) {
      const previous = await client.from("operation_periods").select("*").eq("year", payload.year).eq("half", payload.half).eq("updated_at", revision).maybeSingle();
      if (previous.error) throw previous.error;
      if (!previous.data) throw new Error("운영 일정이 변경되었습니다. 새로고침 후 다시 확인해 주세요.");
      const datesChanged = (["starts_at", "ends_at", "proof_starts_at", "proof_ends_at"] as const)
        .some(key => previous.data[key] !== payload[key]);
      if (previous.data.starts_at === payload.starts_at && previous.data.ends_at === payload.ends_at) {
        payload.workout_proof_ends_at = previous.data.workout_proof_ends_at;
      }
      if (!datesChanged) {
        // Renaming a historical period must not rewrite its original calculation cutoff.
        payload.final_deadline = previous.data.final_deadline;
      }
      // The database validates conflicts and adjusts linked participation dates in
      // this same UPDATE transaction; never save participants in separate requests.
    }
    const query = revision
      ? client.from("operation_periods").update(payload).eq("year", payload.year).eq("half", payload.half).eq("updated_at", revision)
      : client.from("operation_periods").insert(payload);
    const saved = await query.select("year,half").single();
    if (saved.error?.code === "23505") throw new Error("이미 등록된 연도·반기입니다. 해당 일정을 선택해 수정해 주세요.");
    if (saved.error?.code === "23P01") throw new Error("다른 운영 기간과 날짜가 겹칩니다.");
    const conflicts: Record<string, string> = {
      OP_PERIOD_PARTICIPATION_CONFLICT: "변경한 운동 기간을 벗어나는 도중 참여일 또는 개인 종료일이 있습니다. 회원의 참여 기간을 확인하세요.",
      OP_PERIOD_PROOF_CONFLICT: "기존 개인 목표 인증 날짜가 변경한 인증 기간을 벗어납니다. 인증 기간을 확인하세요.",
      OP_PERIOD_WORKOUT_CONFLICT: "기존 운동 기록이 변경한 운동 기간을 벗어납니다. 운동 기간을 확인하세요.",
      OP_PERIOD_EXCEPTION_CONFLICT: "등록된 주간 제외가 변경한 운동 기간을 벗어납니다. 제외 주차를 확인하세요.",
    };
    if (saved.error?.code === "P0001" && conflicts[saved.error.message]) throw new Error(conflicts[saved.error.message]);
    if (saved.error && ["40P01", "40001", "55P03"].includes(saved.error.code)) throw new Error("다른 변경이 처리 중입니다. 잠시 후 저장을 다시 시도해 주세요.");
    if (saved.error || !saved.data) throw new Error("운영 일정을 저장하지 못했습니다. 변경 여부를 확인한 뒤 다시 시도해 주세요.");
    for (const path of ["/", "/operation-periods", "/members", "/members/new", "/workouts", "/workout-records", "/weekly-exceptions", "/penalty-documents"]) revalidatePath(path);
    revalidatePath("/members/[id]/edit", "page");
    return {ok: true, message: "", submittedAt: Date.now(), year: payload.year, half: payload.half};
  } catch (error) {
    return {ok: false, message: error instanceof Error ? error.message : "운영 일정을 저장하지 못했습니다.", submittedAt: Date.now()};
  }
}
