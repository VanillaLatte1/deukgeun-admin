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
      const datesChanged = Object.entries(payload).some(([key, value]) => !["year", "half", "label"].includes(key) && previous.data[key] !== value);
      if (datesChanged) {
        const members = await client.from("member_participations").select("id").eq("year", payload.year).eq("half", payload.half).limit(1);
        if (members.error) throw members.error;
        if (members.data?.length) throw new Error("참여자가 등록된 일정은 날짜를 변경할 수 없습니다. 이름만 수정할 수 있습니다.");
      }
    }
    const query = revision
      ? client.from("operation_periods").update(payload).eq("year", payload.year).eq("half", payload.half).eq("updated_at", revision)
      : client.from("operation_periods").insert(payload);
    const saved = await query.select("year,half").single();
    if (saved.error?.code === "23505") throw new Error("이미 등록된 연도·반기입니다. 해당 일정을 선택해 수정해 주세요.");
    if (saved.error?.code === "23P01") throw new Error("다른 운영 기간과 날짜가 겹칩니다.");
    if (saved.error || !saved.data) throw new Error("운영 일정을 저장하지 못했습니다. 변경 여부를 확인한 뒤 다시 시도해 주세요.");
    for (const path of ["/", "/operation-periods", "/members", "/members/new", "/workouts", "/workout-records", "/weekly-exceptions", "/penalty-documents"]) revalidatePath(path);
    revalidatePath("/members/[id]/edit", "page");
    return {ok: true, message: "", submittedAt: Date.now(), year: payload.year, half: payload.half};
  } catch (error) {
    return {ok: false, message: error instanceof Error ? error.message : "운영 일정을 저장하지 못했습니다.", submittedAt: Date.now()};
  }
}
