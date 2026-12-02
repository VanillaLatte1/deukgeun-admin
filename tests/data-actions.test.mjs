import { test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./load-typescript.mjs";
const memberId = "00000000-0000-4000-8000-000000000001";
const p = {
  id: "p2", member_id: memberId, year: 2026, half: "2", status: "confirmed",
  starts_at: "2026-07-05", ends_at: "2026-12-26", target_sessions: 3, target_minutes: 60,
  overall_goal_achieved: true, penalty_amount: 100000, goal_proof_achieved: false,
  goal_proof_date: null, goal_proof_note: null, partial_week_policy: "pending", evidence_note: null,
};

// In-memory query contract double. No real Supabase client or network is imported.
function fixture() {
  const legacy = createLoader()("src/lib/settlement-period.ts").getSettlementPeriod;
  const tables = {
    operation_periods: [2026, 2027, 2028, 2040].flatMap(year => ["1", "2"].map(half => {
      const p = legacy(year, half);
      return {year, half, label: p.label, starts_at: p.startsAt, ends_at: p.endsAt, workout_proof_ends_at: p.workoutProofEndsAt,
        proof_starts_at: p.proofStartsAt, proof_ends_at: p.proofEndsAt, final_deadline: p.finalDeadline, updated_at: "v1"};
    })),
    members: [{ id: memberId, name: "가상 회원", gender: "M", created_at: "2026-01-01" }, { id: "nonparticipant", name: "미참여 회원" }],
    member_participations: [structuredClone(p), { ...p, id: "p1", half: "1", starts_at: "2026-02-01", ends_at: "2026-06-27", target_sessions: 1 }],
    weekly_goals: [{ member_id: memberId, target_sessions: 5 }],
    workout_sessions: [{ id: "w1", member_id: memberId, workout_date: "2026-07-06", session_no: 1, exercise_type: "general", duration_minutes: 60, notes: "기존 메모", start_image_path: "original/start.jpg", end_image_path: "original/end.jpg", created_at: "2026-07-06", members: [{ name: "가상 회원" }] }],
    weekly_exceptions: [],
  };
  const calls = [];
  const refreshed = [];
  let failureTable;
  let failureOperation;
  let failureMember;
  const client = {
    from(table) {
      calls.push(table);
      let filters = [], offset = 0, end = Infinity, op = "select", payload, single = false;
      const q = {
        select() { return q; }, order() { return q; },
        eq(k, v) { filters.push(r => r[k] === v); return q; },
        in(k, values) { filters.push(r => values.includes(r[k])); return q; },
        neq(k, v) { filters.push(r => r[k] !== v); return q; },
        gte(k, v) { filters.push(r => r[k] >= v); return q; },
        lte(k, v) { filters.push(r => r[k] <= v); return q; },
        lt(k, v) { filters.push(r => r[k] < v); return q; },
        range(a, b) { offset = a; end = b; return q; }, limit(n) { end = n - 1; return q; },
        single() { single = true; return q; }, maybeSingle() { single = true; return q; },
        insert(value) { op = "insert"; payload = value; return q; },
        update(value) { op = "update"; payload = value; return q; },
        then(resolve) {
          if (failureTable === table && (!failureOperation || failureOperation === op) && (!failureMember || failureMember === payload?.member_id)) return Promise.resolve({ data: null, error: new Error("unavailable") }).then(resolve);
          let rows = tables[table].filter(r => filters.every(f => f(r)));
          if (op === "insert") {
            if (table === "member_participations" && tables[table].some(r => r.member_id === payload.member_id && r.year === payload.year && r.half === payload.half)) return Promise.resolve({ data: null, error: { code: "23505" } }).then(resolve);
            rows = [{ ...payload, id: payload.id ?? "new" }]; tables[table].push(...rows);
          }
          if (op === "update") rows.forEach(r => Object.assign(r, payload));
          rows = rows.slice(offset, end + 1);
          return Promise.resolve({ data: structuredClone(single ? rows[0] ?? null : rows), error: null }).then(resolve);
        },
      };
      return q;
    },
    storage: { from: () => ({ createSignedUrls: async paths => ({ data: paths.map(path => ({ path, signedUrl: `https://fixture.invalid/${path}` })), error: null }) }) },
  };
  const load = createLoader({
    "@/lib/supabase-server": { createSupabaseAdmin: () => client, isSupabaseReady: () => true },
    "@/lib/require-admin": { requireAdmin: async () => {} },
    "next/cache": { revalidatePath: path => refreshed.push(path) },
  });
  return { tables, calls, refreshed, load, fail: (table, operation, member) => { failureTable = table; failureOperation = operation; failureMember = member; } };
}

test("entry week queries exclude other weeks, include year boundaries and retain pagination", async () => {
  const f = fixture(), data = f.load("src/lib/data.ts");
  const row = f.tables.workout_sessions[0];
  f.tables.workout_sessions = [
    {...row, id: "before", workout_date: "2026-12-26"},
    ...Array.from({length: 501}, (_, index) => ({...row, id: String(index), workout_date: index === 0 ? "2026-12-27" : "2027-01-02"})),
    {...row, id: "after", workout_date: "2027-01-03"},
  ];
  f.tables.weekly_exceptions = [
    {id:"a",member_id:memberId,week_start:"2026-12-27"},
    {id:"b",member_id:memberId,week_start:"2027-01-03"},
  ];
  const result = await data.getWorkoutWeekData("2026-12-27");
  assert.equal(result.slots.length, 501);
  assert.equal(result.exceptions.length, 1);
  assert.equal(result.exceptions[0].week_start, "2026-12-27");
  assert.equal(f.calls.filter(table => table === "workout_sessions").length, 2);
  const before = f.calls.length;
  for (const week of [undefined, "", "2026-02-30", "2026-12-28"]) await assert.rejects(data.listWorkoutSessionSlots(week));
  assert.equal(f.calls.length, before);
  f.fail("weekly_exceptions");
  await assert.rejects(data.getWorkoutWeekData("2026-12-27"), /unavailable/);
});

test("parallel record lookup preserves valid, malformed and unknown member filter results", async () => {
  for (const requested of ["", memberId, "invalid", "00000000-0000-4000-8000-000000000099"]) {
    const f = fixture(), data = f.load("src/lib/data.ts");
    const expectedId = f.tables.members.some(member => member.id === requested) ? requested : "";
    const expected = await data.listWorkoutsForWeek("2026-07-05", expectedId || undefined);
    const actual = await data.getWorkoutRecordsData("2026-07-05", requested);
    assert.equal(actual.selectedMemberId, expectedId);
    assert.deepEqual(actual.workouts, expected);
  }
});

test("data queries use selected participation only, preserving old records and images", async () => {
  const f = fixture(), data = f.load("src/lib/data.ts");
  const result = await data.getPenaltyDocumentData(2026, "2", "2026-07-05");
  assert.equal(result.summaries.length, 1); assert.equal(result.summaries[0].weeklyTargetSessions, 3);
  assert.equal(result.summaries[0].weeklyFineAmount, 10000);
  assert.ok(result.weekStarts.includes("2026-07-12"), "filter can move forward after selecting an older week");
  assert.equal(f.calls.includes("weekly_goals"), false);
  const existing = structuredClone(f.tables.workout_sessions[0]);
  const records = await data.listWorkoutsForWeek("2026-07-05");
  for (const key of ["id", "member_id", "workout_date", "session_no", "notes", "start_image_path", "end_image_path"]) assert.equal(records[0][key], existing[key]);
  assert.equal(records[0].start_image_url, "https://fixture.invalid/original/start.jpg");
  assert.equal(records[0].end_image_url, "https://fixture.invalid/original/end.jpg");
  assert.deepEqual(f.tables.workout_sessions[0], existing);
});

test("member form history lookup is restricted to that member and keeps earlier semesters", async () => {
  const f = fixture();
  f.tables.member_participations.push({...p, id: "other", member_id: "nonparticipant"});
  const history = await f.load("src/lib/data.ts").listParticipations(undefined, undefined, memberId);
  assert.equal(history.length, 2);
  assert.ok(history.every(row => row.member_id === memberId));
  assert.deepEqual(new Set(history.map(row => row.half)), new Set(["1", "2"]));
});

test("dashboard excludes nonparticipants and distinguishes unknown targets", async () => {
  const f = fixture(), data = f.load("src/lib/data.ts");
  f.tables.member_participations[0].target_sessions = null;
  const dashboard = await data.getDashboardData("2026-07-05");
  assert.equal(dashboard.totals.members, 1); assert.equal(dashboard.memberStats.length, 1);
  assert.equal(dashboard.memberStats[0].targetSessions, null);
  assert.equal(dashboard.totals.workouts, 1);
  f.tables.member_participations = f.tables.member_participations.filter(row => row.half === "1");
  assert.equal((await data.getPenaltyDocumentData(2026, "2")).summaries.length, 0);
});

test("exemption lookup failure stops calculation instead of imposing a fine", async () => {
  const f = fixture(); f.fail("weekly_exceptions");
  await assert.rejects(f.load("src/lib/data.ts").getPenaltyDocumentData(2026, "2"), /unavailable/);
});

test("dashboard boundary week displays two goals but counts the member only once", async () => {
  const f = fixture();
  f.tables.member_participations = [
    { ...p, id: "2027-first", year: 2027, half: "1", starts_at: "2027-01-01", ends_at: "2027-06-30", target_sessions: 1, partial_week_policy: "full" },
    { ...p, id: "2027-second", year: 2027, half: "2", starts_at: "2027-07-01", ends_at: "2027-12-31", target_sessions: 1, partial_week_policy: "full" },
  ];
  f.tables.workout_sessions = [
    { ...f.tables.workout_sessions[0], id: "one", workout_date: "2027-06-28" },
    { ...f.tables.workout_sessions[0], id: "two", workout_date: "2027-07-01" },
  ];
  const dashboard = await f.load("src/lib/data.ts").getDashboardData("2027-06-27");
  assert.equal(dashboard.memberStats.length, 2); assert.equal(dashboard.totals.members, 1);
  assert.equal(dashboard.totals.goals, 1); assert.equal(dashboard.totals.workouts, 2);
  assert.equal(dashboard.memberProgress.length, 1); assert.equal(dashboard.memberProgress[0].status, "complete");
  assert.deepEqual(dashboard.displayRows.map(row => row.recordedSessions), [1, 1]);
  assert.equal(dashboard.displayRows[0].days[4].inPeriod, false);
  assert.equal(dashboard.displayRows[1].days[0].inPeriod, false);
  assert.equal(dashboard.totals.recordedWorkouts, 2);
});

async function dashboardHtml(dashboard, params = {}) {
  const load = createLoader({
    "@/lib/supabase-server": { isSupabaseReady: () => true, createSupabaseAdmin: () => { throw new Error("No live DB in render tests"); } },
    "@/lib/data": { COMMUNITY_START_WEEK: "2026-02-01", getCurrentWeekStart: () => "2026-07-05", getDashboardData: async () => dashboard },
  });
  return renderToStaticMarkup(await load("src/app/page.tsx").default({ searchParams: Promise.resolve(params) }));
}

test("new midweek member is excluded from achievement rates and weekly fines, with activity still visible", async () => {
  const f = fixture();
  f.tables.member_participations = [{ ...p, starts_at: "2026-07-09", target_sessions: 1 }];
  f.tables.workout_sessions[0].workout_date = "2026-07-10";
  const original = structuredClone(f.tables);
  const data = f.load("src/lib/data.ts");
  const dashboard = await data.getDashboardData("2026-07-05");
  assert.equal(dashboard.completionRate, null);
  assert.equal(dashboard.totals.goals, 0);
  assert.equal(dashboard.totals.members, 1);
  assert.equal(dashboard.totals.recordedWorkouts, 1);
  assert.equal(dashboard.memberStats[0].isFirstWeekExempt, true);
  assert.equal(dashboard.memberStats[0].recordedSessions, 1);
  const html = await dashboardHtml(dashboard);
  assert.match(html, /첫 주 면제/);
  assert.doesNotMatch(html, /<progress|<small>%<\/small>|판정 대기/);
  const first = (await data.getPenaltyDocumentData(2026, "2", "2026-07-05")).summaries[0];
  assert.equal(first.firstWeekExemptWeeks, 1);
  assert.equal(first.weeklyFineAmount, 0);
  assert.equal(first.targetSessionsTotal, 0);
  assert.equal(first.completedSessionsTotal, 1);
  const second = (await data.getPenaltyDocumentData(2026, "2", "2026-07-12")).summaries[0];
  assert.equal(second.weeklyFineAmount, 10000);
  assert.equal(second.targetSessionsTotal, 1);
  assert.deepEqual(f.tables, original);
});

test("settlement and dashboard use participation history across semesters without granting another exemption", async () => {
  const f = fixture();
  Object.assign(f.tables.member_participations[0], {starts_at: "2026-07-01", partial_week_policy: "full"});
  f.tables.member_participations[1].ends_at = "2026-06-30";
  const data = f.load("src/lib/data.ts");
  const summary = (await data.getPenaltyDocumentData(2026, "2", "2026-06-28")).summaries[0];
  assert.equal(summary.participation.half, "2");
  assert.equal(summary.firstWeekExemptWeeks, 0);
  assert.equal(summary.weeklyFineAmount, 10000);
  const currentRow = (await data.getDashboardData("2026-06-28")).memberStats.find(row => row.participation.half === "2");
  assert.equal(currentRow.isFirstWeekExempt, false);
  assert.equal(currentRow.targetSessions, 3);
});

test("pending participation keeps raw activity visible without presenting a zero achievement rate", async () => {
  const f = fixture();
  Object.assign(f.tables.member_participations[0], { status: "pending", starts_at: null, ends_at: null, target_sessions: null, target_minutes: null });
  f.tables.workout_sessions.push({ ...f.tables.workout_sessions[0], id: "unlinked", member_id: "nonparticipant", members: [{ name: "미참여 회원" }], duration_minutes: 30 });
  const snapshot = structuredClone(f.tables);
  const dashboard = await f.load("src/lib/data.ts").getDashboardData("2026-07-05");
  assert.equal(dashboard.totals.workouts, 0);
  assert.equal(dashboard.totals.recordedWorkouts, 2);
  assert.equal(dashboard.totals.recordedMinutes, 90);
  assert.equal(dashboard.totals.recordedMembers, 2);
  assert.equal(dashboard.completionRate, null);
  assert.equal(dashboard.reviewMemberCount, 1);
  assert.equal(dashboard.displayRows[0].recordedSessions, 1);
  assert.equal(dashboard.displayRows[0].days[1].count, 1);
  assert.equal(dashboard.dailyActivity[1].count, 2);
  assert.equal(dashboard.recent.length, 2);
  const html = await dashboardHtml(dashboard);
  assert.match(html, /집계 대기/);
  assert.match(html, /확인 중/);
  assert.match(html, /판정 대기/);
  assert.match(html, /1시간 30분/);
  assert.match(html, /가상 회원/);
  assert.match(html, /미참여 회원/);
  assert.doesNotMatch(html, /<progress|<small>%<\/small>/);
  assert.deepEqual(f.tables, snapshot, "dashboard reads must never change source records");
});

test("known zero, no participants, and exemptions have distinct dashboard states", async () => {
  const f = fixture();
  f.tables.workout_sessions = [];
  const data = f.load("src/lib/data.ts");
  const knownZero = await data.getDashboardData("2026-07-05");
  assert.equal(knownZero.completionRate, 0);
  assert.match(await dashboardHtml(knownZero), /0<small>%<\/small>/);
  f.tables.weekly_exceptions.push({ member_id: memberId, week_start: "2026-07-05", reason: "주간 제외" });
  const excused = await data.getDashboardData("2026-07-05");
  assert.equal(excused.completionRate, null);
  assert.equal(excused.totals.excusedMembers, 1);
  assert.match(await dashboardHtml(excused), /이번 주 목표 제외/);
  f.tables.member_participations = [];
  const empty = await data.getDashboardData("2026-07-05");
  assert.equal(empty.completionRate, null);
  const html = await dashboardHtml(empty);
  assert.match(html, /대상 없음/);
  assert.match(html, /이 주차에 표시할 참여 정보가 없습니다/);
  assert.doesNotMatch(html, /집계 대기/);
});

test("partial assessment shows its denominator and does not turn unknown goals into zero progress", async () => {
  const f = fixture();
  f.tables.member_participations[0].target_sessions = 1;
  f.tables.member_participations.push({ ...p, id: "unknown-goal", member_id: "nonparticipant", target_minutes: null });
  const dashboard = await f.load("src/lib/data.ts").getDashboardData("2026-07-05");
  assert.equal(dashboard.completionRate, 100);
  assert.equal(dashboard.totals.goals, 1);
  assert.equal(dashboard.pendingGoalCount, 1);
  const html = await dashboardHtml(dashboard);
  assert.match(html, /일부 집계/);
  assert.match(html, /1명 달성 \/ 판정 가능한 1명/);
  assert.equal((html.match(/<progress /g) ?? []).length, 1);
  assert.match(html, /max="1" value="1"/);
  const filtered = await dashboardHtml(dashboard, { status: "pending", sort: "done_desc" });
  assert.doesNotMatch(filtered, /<progress /);
  assert.match(filtered, /week=2026-07-05&amp;sort=done_desc&amp;status=complete/);
});

test("dashboard propagates source failures rather than replacing them with zero counts", async () => {
  for (const table of ["member_participations", "workout_sessions", "weekly_exceptions"]) {
    const f = fixture(); f.fail(table);
    await assert.rejects(f.load("src/lib/data.ts").getDashboardData("2026-07-05"), /unavailable/);
  }
});

function participationForm(overrides = {}) {
  const form = new FormData();
  for (const [k, v] of Object.entries({ member_id: memberId, year: "2026", half: "2", status: "confirmed", starts_at: "2026-07-05", ends_at: "2026-12-26", target_sessions: "2", target_minutes: "60", overall_goal_achieved: "false", penalty_amount: "120000", goal_proof_achieved: "false", partial_week_policy: "pending", ...overrides })) form.set(k, v);
  return form;
}
test("participation save targets exactly one semester and refreshes all consuming pages", async () => {
  const f = fixture(), actions = f.load("src/app/members/actions.ts");
  const originalFirst = structuredClone(f.tables.member_participations[1]);
  const originalMembers = structuredClone(f.tables.members), originalWorkouts = structuredClone(f.tables.workout_sessions);
  const result = await actions.saveParticipationAction({}, participationForm({ participation_id: "p2" }));
  assert.equal(result.ok, true);
  assert.equal(f.tables.member_participations[0].target_sessions, 2);
  assert.deepEqual(f.tables.member_participations[1], originalFirst);
  assert.deepEqual(f.tables.members, originalMembers); assert.deepEqual(f.tables.workout_sessions, originalWorkouts);
  for (const path of ["/", "/members", "/workouts", "/workout-records", "/weekly-exceptions", "/penalty-documents"]) assert.ok(f.refreshed.includes(path));
  const duplicate = await actions.saveParticipationAction({}, participationForm());
  assert.equal(duplicate.ok, false); assert.match(duplicate.message, /이미/);
  assert.equal(f.tables.member_participations.length, 2);
});

test("all affected server actions reject unauthenticated calls before database or uploads", async () => {
  let databaseCalls = 0;
  const load = createLoader({
    "@/lib/require-admin": { requireAdmin: async () => { throw new Error("로그인 필요"); } },
    "@/lib/supabase-server": { createSupabaseAdmin: () => { databaseCalls++; throw new Error("must not connect"); } },
    "next/cache": { revalidatePath: () => {} },
  });
  for (const [file, names] of [
    ["members", ["createMemberAction", "updateMemberAction", "saveParticipationAction", "addExistingMembersAction"]],
    ["operation-periods", ["saveOperationPeriodAction"]],
    ["workouts", ["createWorkoutSession", "updateWorkoutSession", "deleteWorkoutSession"]],
    ["weekly-exceptions", ["upsertWeeklyExceptionAction", "deleteWeeklyExceptionAction"]],
  ]) for (const name of names) {
    const result = await load(`src/app/${file}/actions.ts`)[name]({}, new FormData());
    assert.equal(result.ok, false); assert.match(result.message, /로그인/);
  }
  assert.equal(databaseCalls, 0);
});

test("nonparticipant workout registration fails before writing any record", async () => {
  const f = fixture();
  const form = new FormData();
  for (const [k, v] of Object.entries({member_id:memberId,workout_date:"2027-01-04",session_no:"1",duration_minutes:"60",exercise_type:"general"})) form.set(k,v);
  const result = await f.load("src/app/workouts/actions.ts").createWorkoutSession({}, form);
  assert.equal(result.ok, false); assert.match(result.message, /참여/);
  assert.equal(f.tables.workout_sessions.length, 1);
});


test("new member saves profile and goals together and retries reuse the same identity", async () => {
  const f = fixture();
  const before = structuredClone(f.tables.member_participations);
  const form = participationForm({ member_id: "00000000-0000-4000-8000-000000000002", name: "신규 가상 회원", gender: "F" });
  for (const field of ["overall_goal_achieved", "goal_proof_achieved", "goal_proof_date", "goal_proof_note"]) form.delete(field);
  const result = await f.load("src/app/members/actions.ts").createMemberAction({}, form);
  assert.equal(result.ok, true);
  assert.equal(result.memberId, f.tables.members.at(-1).id);
  assert.deepEqual(f.tables.member_participations.slice(0, 2), before);
  assert.equal(f.tables.member_participations.at(-1).target_sessions, 2);
  assert.equal(f.tables.member_participations.at(-1).member_id, result.memberId);
  assert.equal(f.tables.member_participations.at(-1).penalty_amount, 120000);
  for (const field of ["overall_goal_achieved", "goal_proof_achieved", "goal_proof_date", "goal_proof_note"]) assert.equal(f.tables.member_participations.at(-1)[field], null);
  const retry = await f.load("src/app/members/actions.ts").createMemberAction({}, form);
  assert.equal(retry.ok, true);
  assert.equal(f.tables.members.length, 3);
  assert.equal(f.tables.member_participations.length, 3);
  form.set("member_id", "00000000-0000-4000-8000-000000000003");
  const duplicate = await f.load("src/app/members/actions.ts").createMemberAction({}, form);
  assert.equal(duplicate.ok, false);
  assert.equal(f.tables.members.length, 3);
});

test("combined member validation precedes writes and partial saves remain resumable", async () => {
  const f = fixture(), actions = f.load("src/app/members/actions.ts");
  const form = participationForm({ member_id: "00000000-0000-4000-8000-000000000002", name: "신규 가상 회원", gender: "F", target_sessions: "0" });
  const initial = structuredClone(f.tables);
  assert.equal((await actions.createMemberAction({}, form)).ok, false);
  assert.deepEqual(f.tables, initial);
  form.set("target_sessions", "3");
  f.fail("member_participations", "insert");
  const failed = await actions.createMemberAction({}, form);
  assert.equal(failed.ok, false);
  assert.match(failed.message, /기본 정보는 저장/);
  assert.equal(f.tables.members.length, 3);
  assert.equal(f.tables.member_participations.length, 2);
  f.fail(undefined);
  const resumed = await actions.createMemberAction(failed, form);
  assert.equal(resumed.ok, true);
  assert.equal(resumed.memberId, failed.memberId);
  assert.equal(f.tables.members.length, 3);
  assert.equal(f.tables.member_participations.length, 3);
});

test("combined edit updates profile and chosen semester without affecting other periods or records", async () => {
  const f = fixture(), actions = f.load("src/app/members/actions.ts");
  const original = structuredClone(f.tables);
  const result = await actions.updateMemberAction({}, participationForm({ name: "수정 가상 회원", gender: "F", participation_id: "p2" }));
  assert.equal(result.ok, true);
  assert.equal(f.tables.members[0].name, "수정 가상 회원");
  assert.equal(f.tables.member_participations[0].target_sessions, 2);
  assert.deepEqual(f.tables.member_participations[1], original.member_participations[1]);
  assert.deepEqual(f.tables.workout_sessions, original.workout_sessions);
  const saved = structuredClone(f.tables);
  assert.equal((await actions.updateMemberAction({}, participationForm({ name: "다른 이름", gender: "F", participation_id: "p1" }))).ok, false);
  assert.deepEqual(f.tables, saved);
});

function transferForm(rows) {
  const form = new FormData(); form.set("year", "2027"); form.set("half", "2"); form.set("members", JSON.stringify(rows)); return form;
}
function transferRow(id = memberId, sourceId = "p2") {
  return {memberId: id, sourceId, targetSessions: "4", targetMinutes: "50", status: "confirmed", startsAt: "2027-07-01", endsAt: "2027-12-31", overall_goal_achieved: true, penalty_amount: 999999, goal_proof_achieved: true};
}

test("roster transfer preserves identity and source, accepts goal edits and resets settlement fields", async () => {
  const f = fixture(), action = f.load("src/app/members/actions.ts").addExistingMembersAction;
  const original = structuredClone(f.tables);
  const result = await action({}, transferForm([{...transferRow(), endsAt: "2027-07-02"}]));
  assert.equal(result.ok, true);
  assert.equal(result.results[0].status, "created");
  const added = f.tables.member_participations.at(-1);
  assert.equal(added.member_id, memberId); assert.equal(added.year, 2027); assert.equal(added.half, "2");
  assert.equal(added.target_sessions, 4); assert.equal(added.target_minutes, 50);
  assert.equal(added.starts_at, "2027-07-01"); assert.equal(added.ends_at, "2027-12-31", "bulk registration always uses the selected semester end");
  for (const field of ["overall_goal_achieved", "penalty_amount", "goal_proof_achieved", "goal_proof_date", "goal_proof_note", "evidence_note"]) assert.equal(added[field], null);
  assert.equal(added.partial_week_policy, "pending");
  assert.deepEqual(f.tables.members, original.members);
  assert.deepEqual(f.tables.member_participations.slice(0, 2), original.member_participations);
  assert.deepEqual(f.tables.workout_sessions, original.workout_sessions);
  const retry = await action({}, transferForm([{...transferRow(), targetSessions: "1"}]));
  assert.equal(retry.results[0].status, "exists");
  assert.equal(f.tables.member_participations.length, 3);
  assert.equal(added.target_sessions, 4, "existing target goals must never be overwritten");
});

test("roster transfer validates every row before writing and keeps failed rows retryable", async () => {
  const f = fixture(), action = f.load("src/app/members/actions.ts").addExistingMembersAction;
  for (const rows of [[], [transferRow(), transferRow()], [{...transferRow(), targetSessions:"0"}], [transferRow(memberId, "unknown")], [transferRow("bad-id")]]) {
    const before = structuredClone(f.tables);
    assert.equal((await action({}, transferForm(rows))).ok, false);
    assert.deepEqual(f.tables, before);
  }
  f.fail("member_participations", "insert");
  const failed = await action({}, transferForm([transferRow()]));
  assert.equal(failed.ok, false); assert.equal(failed.results[0].status, "failed");
  f.fail(undefined);
  assert.equal((await action(failed, transferForm([transferRow()]))).results[0].status, "created");
});

test("transfer defaults retain unknown goals and expose the new participation dates", () => {
  const load = createLoader();
  const period = load("src/lib/settlement-period.ts").getSettlementPeriod(2027, "1");
  const draft = load("src/lib/participation-transfer.ts").makeTransferDraft({...p, target_sessions: null, target_minutes: null}, period);
  assert.equal(draft.targetSessions, ""); assert.equal(draft.targetMinutes, "");
  assert.equal(draft.startsAt, "2027-01-01"); assert.equal(draft.endsAt, "2027-06-30");
  assert.equal(draft.status, "confirmed");
  assert.equal(Object.hasOwn(draft, "overall_goal_achieved"), false);
});

test("retargeting a roster retains goal edits and custom starts but resets automatic ends", () => {
  const load = createLoader();
  const {getSettlementPeriod} = load("src/lib/settlement-period.ts");
  const {makeTransferDraft, retargetTransferDrafts} = load("src/lib/participation-transfer.ts");
  const before = getSettlementPeriod(2027, "1"), after = getSettlementPeriod(2028, "2");
  const full = {...makeTransferDraft(p, before), targetSessions: "5"};
  const custom = {...full, memberId: "custom", targetSessions: "", startsAt: "2027-02-15", endsAt: "2027-04-20"};
  const rows = [full, custom, {...full, memberId: "already-registered"}];
  const original = structuredClone(rows);
  const next = retargetTransferDrafts(rows, before, after, ["already-registered"]);
  assert.deepEqual(rows, original);
  assert.equal(next.length, 2);
  assert.equal(next[0].targetSessions, "5");
  assert.equal(next[0].startsAt, "2028-07-01"); assert.equal(next[0].endsAt, "2028-12-31");
  assert.deepEqual(next[1], {...custom, endsAt: after.endsAt}, "custom starts remain visible for review; automatic ends follow the new semester");
});

test("partial roster failures retain successful rows and retries never duplicate or overwrite them", async () => {
  const f = fixture(), action = f.load("src/app/members/actions.ts").addExistingMembersAction;
  const secondId = "00000000-0000-4000-8000-000000000002";
  f.tables.member_participations.push({...p, id:"p3", member_id:secondId});
  const rows = [transferRow(), transferRow(secondId, "p3")];
  f.fail("member_participations", "insert", secondId);
  const partial = await action({}, transferForm(rows));
  assert.equal(partial.ok, false);
  assert.deepEqual(partial.results.map(row => row.status), ["created", "failed"]);
  assert.equal(f.tables.member_participations.filter(row => row.year === 2027).length, 1);
  f.fail(undefined);
  const retry = await action(partial, transferForm([{...rows[0], targetSessions:"1"}, rows[1]]));
  assert.deepEqual(retry.results.map(row => row.status), ["exists", "created"]);
  assert.equal(f.tables.member_participations.filter(row => row.year === 2027).length, 2);
  assert.equal(f.tables.member_participations.find(row => row.year === 2027 && row.member_id === memberId).target_sessions, 4);
});

test("participation creation returns an identity for subsequent saves", async () => {
  const f = fixture();
  f.tables.member_participations = f.tables.member_participations.filter(row => row.half !== "2");
  const actions = f.load("src/app/members/actions.ts");
  const created = await actions.saveParticipationAction({}, participationForm());
  assert.equal(created.ok, true);
  assert.equal(created.memberId, memberId);
  assert.ok(created.participationId);
  const updated = await actions.saveParticipationAction(created, participationForm({participation_id: created.participationId, target_sessions: "4"}));
  assert.equal(updated.ok, true);
  const rows = f.tables.member_participations.filter(row => row.half === "2");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].target_sessions, 4);
});

test("custom operational dates flow through member save, July dashboard and configured proof assessment", async () => {
  const f = fixture();
  const schedule = f.tables.operation_periods.find(p => p.year === 2027 && p.half === "1");
  Object.assign(schedule, {label: "2027년 상반기", starts_at: "2027-01-03", ends_at: "2027-07-18", workout_proof_ends_at: "2027-07-18", proof_starts_at: "2027-07-01", proof_ends_at: "2027-07-18", final_deadline: "2027-07-18"});
  const form = participationForm({year: "2027", half: "1", starts_at: "2027-01-03", end_mode: "semester", ends_at: "2027-06-30", participation_id: "", partial_week_policy: "full", overall_goal_achieved: "false", goal_proof_achieved: "true", goal_proof_date: "2027-07-12", period_revision: "v1"});
  const result = await f.load("src/app/members/actions.ts").saveParticipationAction({}, form);
  assert.equal(result.ok, true, result.message);
  const added = f.tables.member_participations.at(-1);
  assert.equal(added.ends_at, "2027-07-18");
  f.tables.workout_sessions = [{...f.tables.workout_sessions[0], workout_date: "2027-07-12"}];
  const dashboard = await f.load("src/lib/data.ts").getDashboardData("2027-07-11");
  const row = dashboard.displayRows.find(row => row.participation.year === 2027);
  assert.equal(row.doneSessions, 1); assert.equal(row.recordedSessions, 1);
  assert.equal(row.periodLabel, "2027년 상반기");
  const stored = await f.load("src/lib/data.ts").getParticipation(memberId, 2027, "1");
  const fine = f.load("src/lib/participation.ts").finalFinePolicy(stored);
  assert.equal(fine.rate, 0.5, "July proof uses the administrator's proof period");
  const summary = f.load("src/lib/participation.ts").calculateParticipation(stored, f.tables.workout_sessions, [], "2027-01-03", "2027-07-18");
  assert.equal(summary.completedSessionsTotal, 1);
  assert.ok(summary.weeks.some(week => week.weekStart === "2027-07-11"));
});

test("unregistered or changed operation periods reject member writes before any profile changes", async () => {
  const f = fixture(), action = f.load("src/app/members/actions.ts").createMemberAction;
  const before = structuredClone(f.tables);
  for (const overrides of [{year: "2030"}, {period_revision: "stale"}, {year: "2027", half: "1", starts_at: "2027-07-10"}]) {
    const result = await action({}, participationForm({member_id: "00000000-0000-4000-8000-000000000002", name: "신규 가상 회원", gender: "F", ...overrides}));
    assert.equal(result.ok, false);
    assert.deepEqual(f.tables, before);
  }
  f.fail("operation_periods");
  await assert.rejects(f.load("src/lib/data.ts").getDashboardData("2026-07-05"), /unavailable/);
});

test("schedule actions reject overlap, lock used dates, allow renaming and detect stale editors", async () => {
  const f = fixture(), action = f.load("src/app/operation-periods/actions.ts").saveOperationPeriodAction;
  const make = overrides => {
    const form = new FormData();
    for (const [key, value] of Object.entries({year: "2029", half: "1", label: "2029년 상반기", starts_at: "2029-01-03", ends_at: "2029-07-18", ...overrides})) form.set(key, value);
    return form;
  };
  const result = await action({}, make({}));
  assert.equal(result.ok, true, result.message);
  const created = f.tables.operation_periods.at(-1);
  assert.equal(created.proof_starts_at, "2029-07-01"); assert.equal(created.proof_ends_at, "2029-07-18");
  const overlap = await action({}, make({half: "2", starts_at: "2029-07-18", ends_at: "2029-12-31"}));
  assert.equal(overlap.ok, false); assert.match(overlap.message, /겹칩니다/);
  const original = structuredClone(f.tables.operation_periods.find(p => p.year === 2026 && p.half === "2"));
  const edit = {...original, year: "2026", revision: "v1", label: "2026 하반기 운동 모임"};
  const locked = await action({}, make({...edit, starts_at: "2026-07-02"}));
  assert.equal(locked.ok, false); assert.match(locked.message, /날짜를 변경할 수 없습니다/);
  assert.deepEqual(f.tables.operation_periods.find(p => p.year === 2026 && p.half === "2"), original);
  assert.equal((await action({}, make(edit))).ok, true);
  assert.equal((await action({}, make({...edit, revision: "old"}))).ok, false);
  assert.ok(f.refreshed.includes("/operation-periods") && f.refreshed.includes("/penalty-documents") && f.refreshed.includes("/members/[id]/edit"));
});
