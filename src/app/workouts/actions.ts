"use server";

import { revalidatePath } from "next/cache";

import { listParticipations } from "@/lib/data";
import { requireAdmin } from "@/lib/require-admin";
import { isValidYmd, weekStartForDate, addDays } from "@/lib/calendar";
import { participatesInWeek } from "@/lib/participation";
import { createSupabaseAdmin } from "@/lib/supabase-server";
import { getWorkoutPolicy, nextWorkoutSessionNo, toWorkoutType } from "@/lib/workout-policy";
import { readAllRows } from "@/lib/read-all-rows";

export type WorkoutActionState = {
  ok: boolean;
  message: string;
  submittedAt: number;
};

function fileExtension(file: File) {
  const byName = file.name.split(".").pop();
  if (byName && byName.length <= 8) {
    return byName.toLowerCase();
  }

  if (file.type === "image/png") return "png";
  if (file.type === "image/webp") return "webp";
  return "jpg";
}

async function uploadImage(
  bucket: string,
  memberId: string,
  workoutDate: string,
  type: "start" | "end",
  file: File,
) {
  const supabase = createSupabaseAdmin();
  const ext = fileExtension(file);
  const path = `${memberId}/${workoutDate}/${Date.now()}-${type}.${ext}`;

  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, Buffer.from(await file.arrayBuffer()), {
      contentType: file.type || "application/octet-stream",
      upsert: false,
    });

  if (error) {
    throw error;
  }

  return path;
}

function success(message: string): WorkoutActionState {
  return { ok: true, message, submittedAt: Date.now() };
}

function failure(message: string): WorkoutActionState {
  return { ok: false, message, submittedAt: Date.now() };
}

function revalidateWorkoutPages() {
  revalidatePath("/");
  revalidatePath("/workouts");
  revalidatePath("/workout-records");
  revalidatePath("/penalty-documents");
}

function validateWorkoutInput(
  exerciseTypeRaw: string,
  durationMinutes: number,
) {
  const exerciseType = toWorkoutType(exerciseTypeRaw);
  const policy = getWorkoutPolicy(exerciseType);

  if (!Number.isFinite(durationMinutes) || durationMinutes < policy.minimumValidMinutes) {
    return failure(`${policy.label}은 최소 ${policy.minimumValidMinutes}분 이상이어야 합니다.`);
  }

  return null;
}

function normalizeSessionNo(value: FormDataEntryValue | null) {
  const sessionNo = Number(value ?? 1);
  if (!Number.isFinite(sessionNo)) {
    return 1;
  }
  return Math.max(1, Math.min(5, Math.trunc(sessionNo)));
}

export async function createWorkoutSession(
  _prevState: WorkoutActionState,
  formData: FormData,
): Promise<WorkoutActionState> {
  try {
    await requireAdmin();
    const memberId = String(formData.get("member_id") ?? "").trim();
    const workoutDate = String(formData.get("workout_date") ?? "").trim();
    const requestedSessionNo = Number(formData.get("session_no"));
    const exerciseType = toWorkoutType(String(formData.get("exercise_type") ?? ""));
    const durationMinutes = Number(formData.get("duration_minutes") ?? 0);
    const startImage = formData.get("start_image") as File | null;
    const endImage = formData.get("end_image") as File | null;

    if (!memberId || !isValidYmd(workoutDate)) {
      return failure("회원과 운동 날짜는 필수입니다.");
    }
    if (!Number.isInteger(requestedSessionNo) || requestedSessionNo < 1 || requestedSessionNo > 5) {
      return failure("등록할 회차를 확인해 주세요.");
    }

    const participations = await listParticipations();
    if (!participations.some(p => p.member_id === memberId && participatesInWeek(p, weekStartForDate(workoutDate)))) return failure("해당 주차에 참여가 확정된 회원만 인증을 등록할 수 있습니다.");
    const inputError = validateWorkoutInput(exerciseType, durationMinutes);
    if (inputError) {
      return inputError;
    }

    const supabase = createSupabaseAdmin();
    const weekStart = weekStartForDate(workoutDate);
    const weekEnd = addDays(weekStart, 7);

    const existingSessions = await readAllRows<{ session_no: number }>((from, to) => supabase
      .from("workout_sessions")
      .select("session_no")
      .eq("member_id", memberId)
      .gte("workout_date", weekStart)
      .lt("workout_date", weekEnd)
      .order("id")
      .range(from, to));

    const takenSessions = new Set(existingSessions.map(session => session.session_no));
    const allSessionsTaken = nextWorkoutSessionNo(takenSessions) === null;
    if (allSessionsTaken || takenSessions.has(requestedSessionNo)) {
      revalidatePath("/workouts");
      return failure(allSessionsTaken
        ? "이번 주 1~5회차 인증이 모두 등록되어 있습니다."
        : "등록된 회차가 변경되었습니다. 갱신된 회차를 확인한 뒤 다시 등록해 주세요.");
    }
    const sessionNo = requestedSessionNo;

    const bucket = "workout-proofs";
    const policy = getWorkoutPolicy(exerciseType);
    // The existing schema requires a non-null start path; an empty string means no photo.
    const startPath = startImage && startImage.size > 0
      ? await uploadImage(bucket, memberId, workoutDate, "start", startImage)
      : "";
    const endPath =
      policy.requiredImageCount === 2 && endImage && endImage.size > 0
        ? await uploadImage(bucket, memberId, workoutDate, "end", endImage)
        : null;

    const { error } = await supabase.from("workout_sessions").insert({
      member_id: memberId,
      workout_date: workoutDate,
      session_no: sessionNo,
      exercise_type: exerciseType,
      duration_minutes: durationMinutes,
      start_image_path: startPath,
      end_image_path: endPath,
      created_by: "admin",
    });

    if (error) {
      throw error;
    }

    revalidateWorkoutPages();
    return success("인증 데이터가 저장되었습니다.");
  } catch (error) {
    return failure(error instanceof Error ? error.message : "인증 저장 중 오류가 발생했습니다.");
  }
}

export async function updateWorkoutSession(
  _prevState: WorkoutActionState,
  formData: FormData,
): Promise<WorkoutActionState> {
  try {
    await requireAdmin();
    const id = String(formData.get("id") ?? "").trim();
    const workoutDate = String(formData.get("workout_date") ?? "").trim();
    const requestedSessionNo = Number(formData.get("session_no"));
    const exerciseType = toWorkoutType(String(formData.get("exercise_type") ?? ""));
    const inputDurationMinutes = Number(formData.get("duration_minutes") ?? 0);
    const notesRaw = String(formData.get("notes") ?? "").trim();
    const startImage = formData.get("start_image") as File | null;
    const endImage = formData.get("end_image") as File | null;

    if (!id || !isValidYmd(workoutDate) || !Number.isFinite(inputDurationMinutes)) {
      return failure("수정 값이 올바르지 않습니다.");
    }

    const supabase = createSupabaseAdmin();
    const { data: session, error: sessionError } = await supabase
      .from("workout_sessions")
      .select("member_id, workout_date, exercise_type, start_image_path, end_image_path, session_no")
      .eq("id", id)
      .single();

    if (sessionError || !session) {
      throw sessionError ?? new Error("수정할 인증 내역을 찾을 수 없습니다.");
    }
    if (workoutDate !== session.workout_date) {
      const participations = await listParticipations();
      if (!participations.some(p => p.member_id === session.member_id && participatesInWeek(p, weekStartForDate(workoutDate)))) return failure("변경할 주차에 참여가 확정되어 있지 않습니다.");
    }
    const sessionNo = requestedSessionNo === session.session_no && requestedSessionNo > 5
      ? session.session_no
      : normalizeSessionNo(formData.get("session_no"));

    const policy = getWorkoutPolicy(exerciseType);
    const hasStartImage = Boolean(startImage && startImage.size > 0);
    const hasEndImage = Boolean(endImage && endImage.size > 0);
    const nextStartCandidate = hasStartImage ? (startImage as File) : null;
    const nextEndCandidate = hasEndImage ? (endImage as File) : null;

    if (!Number.isFinite(inputDurationMinutes) || inputDurationMinutes < policy.minimumValidMinutes) {
      return failure(`${policy.label}은 최소 ${policy.minimumValidMinutes}분 이상이어야 합니다.`);
    }

    const weekStart = weekStartForDate(workoutDate);
    const weekEnd = addDays(weekStart, 7);
    const { data: duplicateSessions, error: duplicateError } = await supabase
      .from("workout_sessions")
      .select("id")
      .eq("member_id", session.member_id)
      .eq("session_no", sessionNo)
      .gte("workout_date", weekStart)
      .lt("workout_date", weekEnd)
      .neq("id", id);

    if (duplicateError) {
      throw duplicateError;
    }

    if ((duplicateSessions ?? []).length > 0) {
      return failure("같은 주간에 동일 회차가 이미 있어 수정할 수 없습니다.");
    }

    const bucket = "workout-proofs";

    const [nextStartPath, nextEndPath] = await Promise.all([
      nextStartCandidate
        ? uploadImage(bucket, session.member_id, workoutDate, "start", nextStartCandidate)
        : Promise.resolve<string | null>(null),
      policy.requiredImageCount === 2 && nextEndCandidate
        ? uploadImage(bucket, session.member_id, workoutDate, "end", nextEndCandidate)
        : Promise.resolve<string | null>(null),
    ]);

    const { error } = await supabase
      .from("workout_sessions")
      .update({
        workout_date: workoutDate,
        session_no: sessionNo,
        exercise_type: exerciseType,
        duration_minutes: Math.max(0, inputDurationMinutes),
        notes: notesRaw || null,
        ...(nextStartPath ? { start_image_path: nextStartPath } : {}),
        ...(nextEndPath ? { end_image_path: nextEndPath } : {}),
      })
      .eq("id", id);

    if (error) {
      throw error;
    }

    const removablePaths: string[] = [];
    if (nextStartPath && session.start_image_path) {
      removablePaths.push(session.start_image_path);
    }
    if (nextEndPath && session.end_image_path) {
      removablePaths.push(session.end_image_path);
    }

    if (removablePaths.length > 0) {
      await supabase.storage.from(bucket).remove(removablePaths);
    }

    revalidateWorkoutPages();
    return success("인증 정보가 수정되었습니다.");
  } catch (error) {
    return failure(error instanceof Error ? error.message : "인증 수정 중 오류가 발생했습니다.");
  }
}

export async function deleteWorkoutSession(
  _prevState: WorkoutActionState,
  formData: FormData,
): Promise<WorkoutActionState> {
  try {
    await requireAdmin();
    const id = String(formData.get("id") ?? "").trim();
    if (!id) {
      return failure("삭제 대상이 없습니다.");
    }

    const supabase = createSupabaseAdmin();
    const { error } = await supabase.from("workout_sessions").delete().eq("id", id);

    if (error) {
      throw error;
    }

    revalidateWorkoutPages();
    return success("인증 내역을 삭제했습니다.");
  } catch (error) {
    return failure(error instanceof Error ? error.message : "인증 삭제 중 오류가 발생했습니다.");
  }
}
