import { createSupabaseAdmin } from "@/lib/supabase-server";
import {
  getSettlementPeriod,
  type HalfYearKey,
  type SettlementPeriod,
} from "@/lib/settlement-period";
import { toWorkoutType, type WorkoutType } from "@/lib/workout-policy";

export type { HalfYearKey } from "@/lib/settlement-period";

export const COMMUNITY_START_WEEK = "2026-02-01";
export { WEEKLY_SHORTFALL_FINE_AMOUNT } from "@/lib/participation";
import { addDays, todayYmd, weekStartForDate, overlappingWeeks, isValidYmd } from "@/lib/calendar";
import { calculateParticipation, participatesInWeek, workoutIsInParticipation, type Participation } from "@/lib/participation";
import { readAllRows } from "@/lib/read-all-rows";
import { listOperationPeriods } from "@/lib/operation-periods-server";
import { summarizeMemberProgress } from "@/lib/progress";

export type Member = {
  id: string;
  name: string;
  gender: string | null;
  created_at: string;
};

export type WeeklyException = {
  id: string;
  member_id: string;
  week_start: string;
  reason: string | null;
  created_at: string;
  members: { name: string } | null;
};

type WorkoutSessionRow = {
  id: string;
  member_id: string;
  workout_date: string;
  session_no: number;
  exercise_type: string | null;
  duration_minutes: number;
  start_image_path: string;
  end_image_path: string | null;
  notes: string | null;
  created_at: string;
  members: { name: string } | { name: string }[] | null;
};

type WeeklyExceptionRow = Omit<WeeklyException, "members"> & {
  members: { name: string } | { name: string }[] | null;
};

export type WorkoutSession = Omit<WorkoutSessionRow, "members" | "exercise_type"> & {
  members: { name: string } | null;
  exercise_type: WorkoutType;
  start_image_url: string | null;
  end_image_url: string | null;
};

export type WorkoutSessionSlot = Pick<WorkoutSessionRow, "member_id" | "workout_date" | "session_no">;

export type WorkoutWeekData = {
  weekStart: string;
  slots: WorkoutSessionSlot[];
  exceptions: Pick<WeeklyException, "member_id" | "week_start">[];
};

export type DashboardMemberRow = {
  member: Member;
  participation: Participation;
  periodLabel: string;
  targetSessions: number | null;
  targetMinutes: number | null;
  doneSessions: number;
  doneMinutes: number;
  isExcused: boolean;
  isFirstWeekExempt: boolean;
  excusedReason: string | null;
  participationPending: boolean;
  pendingReason: string | null;
  recordedSessions: number;
  recordedMinutes: number;
  days: { date: string; count: number; minutes: number; inPeriod: boolean }[];
};

export type HalfYearRange = {
  year: number;
  half: HalfYearKey;
  label: string;
  settlementPeriod: SettlementPeriod;
  from: string;
  to: string;
  selectedWeekStart: string;
  defaultWeekStart: string;
  maxWeekStart: string;
};

export function getCurrentWeekStart(baseDate?: Date) {
  return weekStartForDate(todayYmd(baseDate));
}
function getWeekRange(weekStart: string) { return { from: weekStart, to: addDays(weekStart, 7) }; }

export async function listMembers() {
  const supabase = createSupabaseAdmin();
  return readAllRows<Member>((from, to) => supabase.from("members").select("id,name,gender,created_at").order("name").order("id").range(from, to));
}
export async function getMemberById(memberId: string) {
  const { data, error } = await createSupabaseAdmin().from("members").select("id,name,gender,created_at").eq("id", memberId).maybeSingle();
  if (error) throw error;
  return data as Member | null;
}
export async function listParticipations(year?: number, half?: HalfYearKey, memberId?: string) {
  const supabase = createSupabaseAdmin();
  const [rows, periods] = await Promise.all([readAllRows<Participation>((from, to) => {
    let query = supabase.from("member_participations").select("*").order("id");
    if (year !== undefined) query = query.eq("year", year);
    if (half !== undefined) query = query.eq("half", half);
    if (memberId !== undefined) query = query.eq("member_id", memberId);
    return query.range(from, to);
  }), listOperationPeriods()]);
  return rows.map(row => {
    const period = periods.find(p => p.year === row.year && p.half === row.half);
    if (!period) throw new Error("참여 정보에 연결된 운영 기간을 찾을 수 없습니다.");
    return {...row, period};
  });
}
export async function getParticipation(memberId: string, year: number, half: HalfYearKey) {
  return (await listParticipations(year, half, memberId))[0] ?? null;
}

export async function listWeeklyExceptions(weekStart: string) {
  return listWeeklyExceptionsInRange(weekStart, weekStart);
}

export async function listWorkoutsForWeek(weekStart: string, memberId?: string) {
  const supabase = createSupabaseAdmin();
  const range = getWeekRange(weekStart);

  let query = supabase
    .from("workout_sessions")
    .select(
      "id, member_id, workout_date, session_no, exercise_type, duration_minutes, start_image_path, end_image_path, notes, created_at, members(name)",
    )
    .gte("workout_date", range.from)
    .lt("workout_date", range.to)
    .order("created_at", { ascending: false });

  if (memberId) {
    query = query.eq("member_id", memberId);
  }

  const rows = await readAllRows<WorkoutSessionRow>((from, to) => query.order("id").range(from, to));
  const paths = rows.flatMap((row) =>
    [row.start_image_path, row.end_image_path].filter((path): path is string => Boolean(path)),
  );

  const signedMap = new Map<string, string>();
  if (paths.length > 0) {
    const { data: signedImages, error: signedError } = await supabase.storage
      .from("workout-proofs")
      .createSignedUrls(paths, 60 * 60);

    if (signedError) {
      throw signedError;
    }

    for (const item of signedImages ?? []) {
      if (item.path && item.signedUrl) {
        signedMap.set(item.path, item.signedUrl);
      }
    }
  }

  return rows.map((row) => ({
    ...row,
    exercise_type: toWorkoutType(row.exercise_type ?? ""),
    members: Array.isArray(row.members) ? (row.members[0] ?? null) : row.members,
    start_image_url: signedMap.get(row.start_image_path) ?? null,
    end_image_url: row.end_image_path ? signedMap.get(row.end_image_path) ?? null : null,
  }));
}

async function listWorkoutsInRange(from: string, toInclusive: string) {
  const supabase = createSupabaseAdmin();
  return readAllRows<Pick<WorkoutSessionRow, "member_id" | "workout_date" | "duration_minutes">>((start, end) => supabase.from("workout_sessions").select("member_id,workout_date,duration_minutes").gte("workout_date", from).lte("workout_date", toInclusive).order("id").range(start, end));
}
export async function listWeeklyExceptionsInRange(from: string, toInclusive: string) {
  const supabase = createSupabaseAdmin();
  const rows = await readAllRows<WeeklyExceptionRow>((start, end) => supabase.from("weekly_exceptions").select("id,member_id,week_start,reason,created_at,members(name)").gte("week_start", from).lte("week_start", toInclusive).order("week_start").order("id").range(start, end));
  return rows.map(row => ({ ...row, members: Array.isArray(row.members) ? row.members[0] ?? null : row.members }));
}
export async function listWorkoutSessionSlots(weekStart: string) {
  if (!isValidYmd(weekStart) || weekStartForDate(weekStart) !== weekStart) throw new Error("올바른 주차가 필요합니다.");
  const supabase = createSupabaseAdmin();
  return readAllRows<WorkoutSessionSlot>((from, to) => supabase.from("workout_sessions").select("member_id,workout_date,session_no").gte("workout_date", weekStart).lt("workout_date", addDays(weekStart, 7)).order("id").range(from, to));
}

export async function getWorkoutWeekData(weekStart: string): Promise<WorkoutWeekData> {
  if (!isValidYmd(weekStart) || weekStartForDate(weekStart) !== weekStart) throw new Error("올바른 주차가 필요합니다.");
  const supabase = createSupabaseAdmin();
  const [slots, exceptions] = await Promise.all([
    listWorkoutSessionSlots(weekStart),
    readAllRows<WorkoutWeekData["exceptions"][number]>((from, to) => supabase.from("weekly_exceptions").select("member_id,week_start").eq("week_start", weekStart).order("id").range(from, to)),
  ]);
  return { weekStart, slots, exceptions };
}

export async function getWorkoutRecordsData(weekStart: string, requestedMember: string) {
  // Start the records query with the members query, while keeping invalid/unknown
  // member filters equivalent to the existing "all members" behavior.
  const candidate = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(requestedMember) ? requestedMember : undefined;
  const [members, filteredWorkouts] = await Promise.all([
    listMembers(), listWorkoutsForWeek(weekStart, candidate),
  ]);
  const selectedMemberId = candidate && members.some(member => member.id === candidate) ? candidate : "";
  const workouts = candidate && !selectedMemberId ? await listWorkoutsForWeek(weekStart) : filteredWorkouts;
  return { members, workouts, selectedMemberId };
}

export async function getDashboardData(weekStart: string) {
  const [members, participations, workouts, exceptions, periods] = await Promise.all([
    listMembers(), listParticipations(), listWorkoutsForWeek(weekStart), listWeeklyExceptions(weekStart), listOperationPeriods(),
  ]);
  const active = participations.filter(p => participatesInWeek(p, weekStart));
  const pendingParticipations = participations.filter(p => {
    const period = (p.period ?? getSettlementPeriod(p.year, p.half));
    return (p.status === "pending" || !p.starts_at || !p.ends_at) && period.startsAt <= addDays(weekStart, 6) && period.endsAt >= weekStart;
  });
  const memberMap = new Map(members.map(m => [m.id, m]));
  const eligibleWorkouts = workouts.filter(w => active.some(p => p.member_id === w.member_id && workoutIsInParticipation(p, w.workout_date)));
  // Recorded activity is visible even before eligibility can be established.
  // Split boundary-week rows by semester, so their day counts are not duplicated.
  function recordedActivity(p: Participation) {
    const period = (p.period ?? getSettlementPeriod(p.year, p.half));
    const recorded = workouts.filter(w => w.member_id === p.member_id && w.workout_date >= period.startsAt && w.workout_date <= period.endsAt);
    return {
      recordedSessions: recorded.length,
      recordedMinutes: recorded.reduce((sum, w) => sum + w.duration_minutes, 0),
      days: Array.from({ length: 7 }, (_, i) => {
        const date = addDays(weekStart, i);
        const dayWorkouts = recorded.filter(w => w.workout_date === date);
        return { date, count: dayWorkouts.length, minutes: dayWorkouts.reduce((sum, w) => sum + w.duration_minutes, 0), inPeriod: date >= period.startsAt && date <= period.endsAt };
      }),
    };
  }
  const memberStats: DashboardMemberRow[] = active.flatMap(p => {
    const member = memberMap.get(p.member_id);
    if (!member) return [];
    const result = calculateParticipation(p, workouts, exceptions, weekStart, addDays(weekStart, 6), participations);
    const week = result.weeks.find(w => w.weekStart === weekStart);
    const own = eligibleWorkouts.filter(w => w.member_id === p.member_id && workoutIsInParticipation(p, w.workout_date));
    const isFirstWeekExempt = week?.state === "first_week_exempt";
    const isExcused = week?.state === "excused" || isFirstWeekExempt;
    const pending = !week || week.state === "pending" || week.state === "outside";
    return [{ member, participation: p, periodLabel: (p.period ?? getSettlementPeriod(p.year, p.half)).label,
      targetSessions: isExcused ? -1 : pending ? null : p.target_sessions,
      targetMinutes: p.target_minutes, doneSessions: own.length,
      doneMinutes: own.reduce((sum, w) => sum + w.duration_minutes, 0), isExcused, isFirstWeekExempt,
      excusedReason: isFirstWeekExempt ? "다음 일요일부터 목표를 적용합니다. 운동 기록은 유지됩니다." : exceptions.find(e => e.member_id === p.member_id)?.reason ?? null,
      participationPending: false,
      pendingReason: pending ? p.target_sessions === null || p.target_minutes === null
        ? "주간 목표·기본 시간 확인 필요" : "반기 경계·참여 종료 주의 목표 계산 기준 확인 필요" : null,
      ...recordedActivity(p) }];
  });
  const pendingStats: DashboardMemberRow[] = pendingParticipations.flatMap(p => {
    const member = memberMap.get(p.member_id);
    if (!member) return [];
    return [{ member, participation: p, periodLabel: (p.period ?? getSettlementPeriod(p.year, p.half)).label,
      targetSessions: null, targetMinutes: p.target_minutes, doneSessions: 0, doneMinutes: 0,
      isExcused: false, isFirstWeekExempt: false, excusedReason: null, participationPending: true,
      pendingReason: "참여 여부·기간 확인 필요", ...recordedActivity(p) }];
  });
  const memberProgress = summarizeMemberProgress(memberStats);
  const displayRows = [...memberStats, ...pendingStats];
  const goals = memberProgress.filter(s => s.status === "complete" || s.status === "in_progress").length;
  const completed = memberProgress.filter(s => s.status === "complete").length;
  return {
    weekStart, periods, memberStats, memberProgress, displayRows, recent: workouts.slice(0, 6), exceptions,
    pendingParticipationCount: pendingParticipations.length,
    pendingGoalCount: memberStats.filter(row => row.targetSessions === null).length,
    reviewMemberCount: new Set(displayRows.filter(row => row.targetSessions === null).map(row => row.member.id)).size,
    completionRate: goals > 0 ? Math.round(completed / goals * 100) : null,
    dailyActivity: Array.from({ length: 7 }, (_, i) => {
      const date = addDays(weekStart, i);
      const dayWorkouts = workouts.filter(w => w.workout_date === date);
      return { date, count: dayWorkouts.length, minutes: dayWorkouts.reduce((sum, w) => sum + w.duration_minutes, 0) };
    }),
    totals: {
      members: new Set(active.map(p => p.member_id)).size,
      activeMembers: memberProgress.filter(s => s.status !== "excused").length,
      excusedMembers: memberProgress.filter(s => s.status === "excused").length,
      goals,
      workouts: eligibleWorkouts.length, minutes: eligibleWorkouts.reduce((sum, w) => sum + w.duration_minutes, 0),
      recordedWorkouts: workouts.length, recordedMinutes: workouts.reduce((sum, w) => sum + w.duration_minutes, 0),
      recordedMembers: new Set(workouts.map(w => w.member_id)).size,
    },
  };
}

export function getHalfYearRange(year: number, half: HalfYearKey, requestedWeekStart?: string, settlementPeriod = getSettlementPeriod(year, half)): HalfYearRange {
  const from = COMMUNITY_START_WEEK > settlementPeriod.startsAt ? COMMUNITY_START_WEEK : settlementPeriod.startsAt;
  const maxTo = settlementPeriod.workoutProofEndsAt;
  const today = todayYmd();
  const available = overlappingWeeks(from, today < maxTo ? today : maxTo);
  const maxWeekStart = available.at(-1) ?? "";
  const selectedWeekStart = requestedWeekStart && available.includes(requestedWeekStart) ? requestedWeekStart : maxWeekStart;
  const end = selectedWeekStart ? addDays(selectedWeekStart, 6) : addDays(from, -1);
  return { year, half, label: settlementPeriod.label, settlementPeriod, from,
    to: end < maxTo ? end : maxTo, selectedWeekStart, defaultWeekStart: maxWeekStart, maxWeekStart };
}

export async function getPenaltyDocumentData(year: number, half: HalfYearKey, requestedWeekStart?: string) {
  const period = (await listOperationPeriods()).find(p => p.year === year && p.half === half);
  if (!period) throw new Error("등록된 운영 기간을 선택해 주세요.");
  const range = getHalfYearRange(year, half, requestedWeekStart, period);
  const weekStarts = range.maxWeekStart ? overlappingWeeks(range.from, addDays(range.maxWeekStart, 6)) : [];
  const [members, participations, workouts, exceptions] = await Promise.all([
    listMembers(), listParticipations(), listWorkoutsInRange(range.from, range.to),
    listWeeklyExceptionsInRange(weekStartForDate(range.from), range.to),
  ]);
  const summaries = members.flatMap(member => {
    const participation = participations.find(p => p.member_id === member.id && p.year === year && p.half === half);
    if (!participation) return [];
    return [{ member, participation, ...calculateParticipation(participation, workouts, exceptions, range.from, range.to, participations) }];
  });
  return { range, weekStarts, summaries };
}
