"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/require-admin";
import { parseParticipationInput } from "@/lib/participation-input";
import { createSupabaseAdmin } from "@/lib/supabase-server";
import { requireOperationPeriod } from "@/lib/operation-periods-server";
import type { TransferDraft, TransferSource } from "@/lib/participation-transfer";

export type MemberActionState = { ok: boolean; message: string; submittedAt: number; memberId?: string; participationId?: string };
function refreshMembers() {
  for (const path of ["/", "/members", "/workouts", "/workout-records", "/weekly-exceptions", "/penalty-documents"]) revalidatePath(path);
  revalidatePath("/members/[id]/edit", "page");
}
function profile(form: FormData) {
  const name = String(form.get("name") ?? "").trim();
  const gender = String(form.get("gender") ?? "").trim();
  if (!name || name.length > 100) throw new Error("회원 이름을 1~100자로 입력하세요.");
  if (!["M", "F"].includes(gender)) throw new Error("성별을 선택하세요.");
  return { name, gender };
}
function memberId(form: FormData) {
  const id = String(form.get("member_id") ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new Error("기존 회원을 선택하세요.");
  return id;
}
function failure(error: unknown): MemberActionState {
  return { ok: false, message: error instanceof Error ? error.message : "저장하지 못했습니다. 참여 스키마와 연결 상태를 확인해 주세요.", submittedAt: Date.now() };
}

// A stable form ID lets retries resume the same member after a partial save.
async function saveMemberDetails(form: FormData, creating: boolean): Promise<MemberActionState> {
  let id: string | undefined;
  let participationId: string | undefined;
  let profileSaved = false;
  try {
    await requireAdmin();
    id = memberId(form);
    const payload = profile(form);
    const participation = { ...parseParticipationInput(form, await requireOperationPeriod(form)), member_id: id };
    const supabase = createSupabaseAdmin();
    const { data: existingMember, error: memberError } = await supabase.from("members").select("id").eq("id", id).maybeSingle();
    if (memberError) throw memberError;
    if (!creating && !existingMember) throw new Error("회원을 찾을 수 없습니다.");
    if (creating) {
      const { data: duplicate, error } = await supabase.from("members").select("id").eq("name", payload.name).neq("id", id).limit(1);
      if (error) throw error;
      if (duplicate?.length) throw new Error("같은 이름의 회원이 있습니다. 회원 목록에서 해당 회원의 목표를 설정해 주세요.");
    }
    const { data: existingParticipation, error: participationError } = await supabase.from("member_participations")
      .select("id").eq("member_id", id).eq("year", participation.year).eq("half", participation.half).maybeSingle();
    if (participationError) throw participationError;
    participationId = existingParticipation?.id;
    const requestedId = String(form.get("participation_id") ?? "");
    if (requestedId && requestedId !== participationId) throw new Error("참여 정보가 변경되었습니다. 목록에서 다시 확인해 주세요.");
    const query = existingMember
      ? supabase.from("members").update(payload).eq("id", id)
      : supabase.from("members").insert({ ...payload, id });
    const { data, error } = await query.select("id").single();
    if (error || !data) throw error ?? new Error("등록한 회원을 확인하지 못했습니다.");
    profileSaved = true;
    const participationQuery = participationId
      ? supabase.from("member_participations").update(participation).eq("id", participationId).eq("member_id", id).eq("year", participation.year).eq("half", participation.half)
      : supabase.from("member_participations").insert(participation);
    const saved = await participationQuery.select("id").single();
    if (saved.error || !saved.data) throw saved.error ?? new Error("목표 정보를 저장하지 못했습니다.");
    refreshMembers();
    return { ok: true, message: "회원 정보와 목표를 저장했습니다.", submittedAt: Date.now(), memberId: id, participationId: saved.data.id };
  } catch (error) {
    if (profileSaved) refreshMembers();
    return { ...failure(error), memberId: id, participationId,
      ...(profileSaved ? { message: "기본 정보는 저장됐지만 목표·참여 정보 저장은 완료하지 못했습니다. 입력은 유지했습니다. 다시 저장하면 같은 회원에게 이어서 저장합니다." } : {}) };
  }
}

export async function createMemberAction(_state: MemberActionState, form: FormData): Promise<MemberActionState> {
  return saveMemberDetails(form, true);
}

export async function updateMemberAction(_state: MemberActionState, form: FormData): Promise<MemberActionState> {
  return saveMemberDetails(form, false);
}

export async function saveParticipationAction(_state: MemberActionState, form: FormData): Promise<MemberActionState> {
  try {
    await requireAdmin();
    const id = memberId(form);
    const payload = { ...parseParticipationInput(form, await requireOperationPeriod(form)), member_id: id };
    const participationId = String(form.get("participation_id") ?? "");
    const supabase = createSupabaseAdmin();
    // Insert never silently overwrites an existing semester, including concurrent requests.
    const query = participationId
      ? supabase.from("member_participations").update(payload).eq("id", participationId).eq("member_id", id).eq("year", payload.year).eq("half", payload.half)
      : supabase.from("member_participations").insert(payload);
    const { data, error } = await query.select("id").single();
    if (error?.code === "23505") throw new Error("이미 해당 반기에 등록된 회원입니다. 참여 목록에서 수정해 주세요.");
    if (error || !data) throw error ?? new Error("수정할 참여 정보를 찾을 수 없습니다.");
    refreshMembers();
    return { ok: true, message: "선택한 반기의 참여·목표·정산 정보를 저장했습니다.", submittedAt: Date.now(), memberId: id, participationId: data.id };
  } catch (error) { return failure(error); }
}

export type MemberTransferResult = { memberId: string; status: "created" | "exists" | "failed" };
export type MemberTransferState = { ok: boolean; message: string; submittedAt: number; results: MemberTransferResult[] };

export async function addExistingMembersAction(_state: MemberTransferState, form: FormData): Promise<MemberTransferState> {
  const results: MemberTransferResult[] = [];
  try {
    await requireAdmin();
    const input: unknown = JSON.parse(String(form.get("members") ?? "[]"));
    if (!Array.isArray(input) || input.length === 0 || input.length > 200) throw new Error("추가할 회원을 1~200명 선택하세요.");
    const period = await requireOperationPeriod(form);
    const rows = input.map((value: TransferDraft) => {
      if (!value || typeof value !== "object" || typeof value.sourceId !== "string" || !value.sourceId) throw new Error("불러올 명단을 다시 선택하세요.");
      // Only editable participation fields are accepted; prior results/proofs never carry over.
      const fields = new FormData();
      for (const [key, field] of Object.entries({
        member_id: value.memberId, year: form.get("year"), half: form.get("half"),
        target_sessions: value.targetSessions, target_minutes: value.targetMinutes,
        starts_at: value.startsAt, end_mode: "semester", partial_week_policy: "pending",
        ...(value.entryMode !== undefined ? {entry_mode: value.entryMode, entry_week: value.entryWeek ?? ""} : {}),
      })) fields.set(key, String(field ?? ""));
      return { sourceId: value.sourceId, payload: { ...parseParticipationInput(fields, period), member_id: memberId(fields) } };
    });
    if (new Set(rows.map(row => row.payload.member_id)).size !== rows.length) throw new Error("같은 회원을 중복 선택할 수 없습니다.");
    const supabase = createSupabaseAdmin();
    const { data: sources, error: sourceError } = await supabase.from("member_participations")
      .select("id,member_id,year,half").in("id", rows.map(row => row.sourceId));
    if (sourceError) throw sourceError;
    const { year, half } = rows[0].payload;
    for (const row of rows) {
      const source = (sources as TransferSource[] | null)?.find(p => p.id === row.sourceId && p.member_id === row.payload.member_id);
      if (!source || (source.year === year && source.half === half)) throw new Error("다른 기간의 회원 명단에서 선택해 주세요.");
    }
    const { data: existing, error: existingError } = await supabase.from("member_participations")
      .select("member_id").eq("year", year).eq("half", half).in("member_id", rows.map(row => row.payload.member_id));
    if (existingError) throw existingError;
    const registered = new Set((existing ?? []).map(row => row.member_id as string));
    for (const { payload } of rows) {
      const id = payload.member_id;
      if (registered.has(id)) { results.push({ memberId: id, status: "exists" }); continue; }
      try {
        const saved = await supabase.from("member_participations").insert(payload).select("id").single();
        if (saved.error || !saved.data) {
          // A lost response or a concurrent registration is resolved by independent readback.
          const check = await supabase.from("member_participations").select("id").eq("member_id", id).eq("year", year).eq("half", half).maybeSingle();
          results.push({ memberId: id, status: !check.error && check.data ? "exists" : "failed" });
        } else results.push({ memberId: id, status: "created" });
      } catch { results.push({ memberId: id, status: "failed" }); }
    }
    refreshMembers();
    const failed = results.filter(result => result.status === "failed").length;
    return { ok: failed === 0, message: failed ? `${failed}명은 저장 결과를 확인하지 못했습니다. 남은 회원을 확인하고 다시 등록해 주세요.` : "", submittedAt: Date.now(), results };
  } catch (error) {
    return { ...failure(error), results };
  }
}
