import { test } from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "./load-typescript.mjs";
const load = createLoader();
const { calculateParticipation: calculate, participatesInWeek, finalFinePolicy, participationExemptWeek } = load("src/lib/participation.ts");
const { todayYmd, weekStartForDate, isValidYmd, overlappingWeeks } = load("src/lib/calendar.ts");
const { parseParticipationInput } = load("src/lib/participation-input.ts");
const { getProgressStatus } = load("src/lib/progress.ts");
const { readAllRows } = load("src/lib/read-all-rows.ts");
const base = {
  id: "p1", member_id: "m1", year: 2026, half: "2", status: "confirmed",
  starts_at: "2026-07-01", ends_at: "2026-12-26", target_sessions: 3, target_minutes: 60,
  overall_goal_achieved: false, penalty_amount: 100000, goal_proof_achieved: false,
  goal_proof_date: null, partial_week_policy: "pending",
};
const workout = date => ({ member_id: "m1", workout_date: date, duration_minutes: 60 });

test("automatic session recommendation excludes occupied slots and ignores legacy numbers outside 1-5", () => {
  const {nextWorkoutSessionNo} = load("src/lib/workout-policy.ts");
  assert.equal(nextWorkoutSessionNo([]),1);
  assert.equal(nextWorkoutSessionNo([1,3,3]),2);
  assert.equal(nextWorkoutSessionNo(new Set([1,2,3,4])),5);
  assert.equal(nextWorkoutSessionNo([5,4,3,2,1]),null);
  assert.equal(nextWorkoutSessionNo([0,6,1.5]),1);
});

test("H2 personal-goal certification follows the workout period without adding an exercise week", () => {
  const {parseOperationPeriod, toSettlementPeriod} = load("src/lib/operation-period.ts");
  const form = new FormData();
  for (const [key, value] of Object.entries({year: "2026", half: "2", label: "2026년 하반기", starts_at: "2026-07-20", ends_at: "2026-12-12", proof_starts_at: "2026-12-13", proof_ends_at: "2026-12-19"})) form.set(key, value);
  const period = toSettlementPeriod({...parseOperationPeriod(form), updated_at: "v1"});
  const participation = {...base, period, starts_at: period.startsAt, ends_at: period.endsAt, target_sessions: 1, goal_proof_achieved: true, goal_proof_date: "2026-12-13"};
  const result = calculate(participation, [workout("2026-12-12"), workout("2026-12-13")], [], "2026-12-06", "2026-12-19");
  assert.equal(result.completedSessionsTotal, 1);
  assert.deepEqual(result.weeks.map(w => w.weekStart), ["2026-12-06"]);
  assert.equal(result.weeklyFineAmount, 0);
  assert.equal(result.finalFineAmount, 50000);
  for (const goal_proof_date of ["2026-12-13", "2026-12-19"]) {
    const input = new FormData();
    for (const [key, value] of Object.entries({...participation, goal_proof_date})) if (key !== "period") input.set(key, String(value ?? ""));
    assert.equal(parseParticipationInput(input, period).goal_proof_date, goal_proof_date);
    assert.equal(finalFinePolicy({...participation, goal_proof_date}).amount, 50000);
    for (const invalid of ["2026-12-12", "2026-12-20"]) {
      input.set("goal_proof_date", invalid);
      assert.throws(() => parseParticipationInput(input, period), /인증 기간/);
      assert.equal(finalFinePolicy({...participation, goal_proof_date: invalid}).amount, null);
    }
  }
  assert.equal(finalFinePolicy({...participation, overall_goal_achieved: true}).amount, 0);
  assert.equal(finalFinePolicy({...participation, goal_proof_achieved: false, goal_proof_date: null}).amount, 100000);
});

test("a new midweek participant is exempt until Saturday; records and later targets remain intact", () => {
  for (const starts_at of ["2026-07-06", "2026-07-09", "2026-07-11"]) {
    for (const partial_week_policy of ["pending", "full"]) {
      const p = { ...base, starts_at, partial_week_policy };
      const result = calculate(p, [workout(starts_at)], [], "2026-07-05", "2026-07-18");
      assert.deepEqual(result.weeks.map(week => week.state), ["first_week_exempt", "shortfall"]);
      assert.equal(result.firstWeekExemptWeeks, 1);
      assert.equal(result.excusedWeeks, 0);
      assert.equal(result.completedSessionsTotal, 1);
      assert.equal(result.activeWeeks, 1);
      assert.equal(result.targetSessionsTotal, 3);
      assert.equal(result.weeklyFineAmount, 10000);
      const firstOnly = calculate(p, [workout(starts_at)], [], "2026-07-05", "2026-07-11");
      assert.equal(firstOnly.weeklyFineAmount, 0);
      assert.equal(firstOnly.targetSessionsTotal, 0);
      assert.equal(calculate(p, [], [], "2026-07-12", "2026-07-18").firstWeekExemptWeeks, 0);
    }
  }
});

test("opening weeks are normal regardless of weekday; later Sunday or weekday entries exempt one week", () => {
  const period = {...load("src/lib/settlement-period.ts").getSettlementPeriod(2026, "2"), startsAt:"2026-07-20", endsAt:"2026-12-12", workoutProofEndsAt:"2026-12-12"};
  const regular = {...base, period, starts_at:period.startsAt, ends_at:period.endsAt};
  assert.equal(participationExemptWeek(regular), null);
  const first = calculate(regular, [], [], "2026-07-19", "2026-07-25");
  assert.equal(first.firstWeekExemptWeeks, 0); assert.equal(first.weeklyFineAmount, 10000);
  assert.equal(first.targetSessionsTotal, 3);
  const unknownGoal = calculate({...regular,target_sessions:null},[],[],"2026-07-19","2026-07-25");
  assert.equal(unknownGoal.weeklyFineAmount,null);
  assert.deepEqual(unknownGoal.pendingReasons,["주간 목표 또는 기본 운동 시간 미확정"]);
  assert.equal(calculate(regular, [], [], "2026-12-06", "2026-12-12").weeklyFineAmount, 10000);
  for (const starts_at of ["2026-10-18", "2026-10-20", "2026-10-24"]) {
    const late = {...regular, starts_at};
    assert.equal(participationExemptWeek(late), "2026-10-18");
    assert.deepEqual(calculate(late, [], [], "2026-10-18", "2026-10-31").weeks.map(w=>w.state), ["first_week_exempt","shortfall"]);
  }
  assert.equal(participationExemptWeek({...regular,status:"pending"}),null);
});

test("first-week exemption does not turn missing goals into failure or change the ending week", () => {
  const p = { ...base, starts_at: "2026-07-09", target_sessions: null };
  const result = calculate(p, [], [], "2026-07-05", "2026-07-18");
  assert.deepEqual(result.weeks.map(week => week.state), ["first_week_exempt", "pending"]);
  assert.equal(result.weeklyFineAmount, null);
  assert.deepEqual(result.shortfallWeekStarts, []);
  const oneWeek = calculate({...base, starts_at: "2026-07-09", ends_at: "2026-07-10"}, [], [], "2026-07-05", "2026-07-11");
  assert.equal(oneWeek.firstWeekExemptWeeks, 1);
  assert.equal(oneWeek.weeklyFineAmount, 0);
});

test("an exemption in the old semester does not exempt the next semester's opening week", () => {
  const december = {...base, starts_at:"2026-12-31", ends_at:"2026-12-31"};
  const january = {...base, year:2027, half:"1", starts_at:"2027-01-01", ends_at:"2027-06-30"};
  assert.equal(participationExemptWeek(december),"2026-12-27");
  assert.equal(participationExemptWeek(january),null);
  const result=calculate(january,[],[],"2027-01-01","2027-01-09");
  assert.deepEqual(result.weeks.map(w=>w.state),["shortfall","shortfall"]);
  assert.equal(result.weeklyFineAmount,20000);
});

test("same member has independent targets and final settlement in two semesters", () => {
  const first = { ...base, id: "first", half: "1", starts_at: "2026-01-01", ends_at: "2026-06-27", target_sessions: 1, overall_goal_achieved: true };
  const second = { ...base, target_sessions: 3 };
  const records = [workout("2026-02-02"), workout("2026-07-06"), workout("2026-07-07")];
  const before = calculate(first, records, [], "2026-02-01", "2026-02-07");
  assert.equal(before.totalFineAmount, 0);
  assert.equal(calculate(second, records, [], "2026-07-05", "2026-07-11").totalFineAmount, 110000);
  second.target_sessions = 1; second.overall_goal_achieved = true; second.penalty_amount = 500000;
  assert.deepEqual(calculate(first, records, [], "2026-02-01", "2026-02-07"), before);
});

test("no participation in next semester means no eligible member", () => {
  const onlyFirst = { ...base, half: "1", starts_at: "2026-02-01", ends_at: "2026-06-30" };
  assert.equal(participatesInWeek(onlyFirst, "2026-07-05"), false);
  assert.equal(participatesInWeek({ ...base, status: "pending" }, "2026-07-05"), false);
});

test("late entry exempts the first week while keeping the end-week policy", () => {
  const p = { ...base, starts_at: "2026-07-07", ends_at: "2026-07-15" };
  const result = calculate(p, [workout("2026-07-06"), workout("2026-07-07"), workout("2026-07-16")], [], "2026-07-01", "2026-07-25");
  assert.deepEqual(result.weeks.map(w => w.state), ["outside", "first_week_exempt", "pending", "outside"]);
  assert.equal(result.activeWeeks, 1); assert.equal(result.completedSessionsTotal, 1);
  assert.equal(result.totalFineAmount, null);
  assert.equal(participatesInWeek(p, "2026-07-05"), true);
  const approved = calculate({ ...p, partial_week_policy: "full" }, [], [], "2026-07-01", "2026-07-25");
  assert.equal(approved.weeklyFineAmount, 10000);
});

test("exemption on partial week is distinct from outside participation", () => {
  const p = { ...base, starts_at: "2026-07-07", ends_at: "2026-07-15", overall_goal_achieved: true };
  const result = calculate(p, [], [{ member_id: "m1", week_start: "2026-07-05" }, { member_id: "m1", week_start: "2026-07-12" }], "2026-07-01", "2026-07-25");
  assert.deepEqual(result.weeks.map(w => w.state), ["outside", "first_week_exempt", "excused", "outside"]);
  assert.equal(result.excusedWeeks, 1); assert.equal(result.firstWeekExemptWeeks, 1); assert.equal(result.outsideWeeks, 2);
  assert.equal(result.totalFineAmount, 0);
});

test("unset targets are held even when all weeks exempt or final goal achieved", () => {
  for (const changes of [{ target_sessions: null }, { target_minutes: null }]) {
    const result = calculate({ ...base, ...changes, overall_goal_achieved: true }, [], [{ member_id: "m1", week_start: "2026-07-05" }], "2026-07-05", "2026-07-11");
    assert.equal(result.weeklyFineAmount, null); assert.equal(result.totalFineAmount, null);
  }
  assert.equal(getProgressStatus(20, null), "pending");
});

test("weekly fines remain available while final outcome, penalty, or proof is pending", () => {
  for (const changes of [{ overall_goal_achieved: null }, { penalty_amount: null }, { goal_proof_achieved: null }, { goal_proof_achieved: true, goal_proof_date: "2026-06-15" }]) {
    const result = calculate({ ...base, ...changes }, [], [], "2026-07-05", "2026-07-11");
    assert.equal(result.weeklyFineAmount, 10000);
    assert.equal(result.totalFineAmount, 10000);
    assert.equal(result.finalFineAmount, null);
    assert.ok(result.pendingReasons.length > 0);
  }
  assert.equal(finalFinePolicy({ ...base, goal_proof_achieved: true, goal_proof_date: "2026-12-15" }).amount, 50000);
  assert.equal(finalFinePolicy({ ...base, overall_goal_achieved: true }).amount, 0);
});

test("final decisions add only the resolved final fine without changing accrued weekly fines", () => {
  const records = [workout("2026-07-06")];
  for (const [changes, finalAmount, total] of [
    [{overall_goal_achieved: null, penalty_amount: null}, null, 20000],
    [{overall_goal_achieved: true, penalty_amount: null, goal_proof_achieved: null}, 0, 20000],
    [{overall_goal_achieved: false, goal_proof_achieved: false}, 100000, 120000],
    [{overall_goal_achieved: false, goal_proof_achieved: true, goal_proof_date: "2026-12-15"}, 50000, 70000],
    [{overall_goal_achieved: null}, null, 20000],
  ]) {
    const result = calculate({...base, ...changes}, records, [], "2026-07-05", "2026-07-18");
    assert.equal(result.weeklyFineAmount, 20000);
    assert.equal(result.finalFineAmount, finalAmount);
    assert.equal(result.totalFineAmount, total);
  }
  const zero = calculate({...base, overall_goal_achieved: null, target_sessions: 1}, records, [], "2026-07-05", "2026-07-11");
  assert.equal(zero.totalFineAmount, 0); assert.equal(zero.finalFineAmount, null);
});

test("whole-week shortfall formula and recorded workout inclusion are preserved", () => {
  const result = calculate(base, [workout("2026-07-06"), workout("2026-07-07")], [], "2026-07-05", "2026-07-18");
  assert.equal(result.shortfallWeeks, 2); assert.equal(result.weeklyFineAmount, 20000);
  assert.equal(result.completedSessionsTotal, 2); assert.equal(result.targetSessionsTotal, 6);
});

test("semester boundary never counts another semester's workouts", () => {
  const records = [workout("2026-06-30"), workout("2026-07-01")];
  const result = calculate({ ...base, starts_at: "2026-07-01", partial_week_policy: "full", target_sessions: 1 }, records, [], "2026-07-01", "2026-07-04");
  assert.equal(result.weeks[0].weekStart, "2026-06-28");
  assert.equal(result.completedSessionsTotal, 1); assert.equal(result.weeklyFineAmount, 0);
});

test("unconfirmed dates and future participation do not produce payable totals", () => {
  assert.equal(calculate({ ...base, status: "pending", starts_at: null, ends_at: null }, [], [], "2026-07-01", "2026-07-11").totalFineAmount, null);
  const future = calculate({ ...base, starts_at: "2026-10-01" }, [], [], "2026-07-01", "2026-07-11");
  assert.equal(future.shortfallWeeks, 0); assert.equal(future.totalFineAmount, null);
});

test("date-only arithmetic handles KST midnight, year boundaries, leap days", () => {
  assert.equal(todayYmd(new Date("2026-12-31T15:00:00Z")), "2027-01-01");
  assert.equal(weekStartForDate("2027-01-01"), "2026-12-27");
  assert.equal(weekStartForDate("2026-10-20"), "2026-10-18");
  assert.equal(isValidYmd("2026-02-30"), false); assert.equal(isValidYmd("2028-02-29"), true);
  assert.deepEqual(overlappingWeeks("2026-07-01", "2026-07-04"), ["2026-06-28"]);
});

test("business date and week assignment are independent of host timezone", () => {
  const previous = process.env.TZ;
  try {
    for (const timezone of ["UTC", "Asia/Seoul", "America/Los_Angeles"]) {
      process.env.TZ = timezone;
      assert.equal(todayYmd(new Date("2026-12-31T15:00:00Z")), "2027-01-01");
      assert.equal(weekStartForDate("2026-07-01"), "2026-06-28");
    }
  } finally {
    if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous;
  }
});

function form(changes = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ year: "2026", half: "2", starts_at: "2026-07-01", ends_at: "2026-12-31", partial_week_policy: "pending", ...changes })) data.set(key, value);
  return data;
}
test("server input validates dates, boundaries, integer targets, and nullable settlement", () => {
  const unknown = parseParticipationInput(form());
  assert.equal(unknown.target_sessions, null); assert.equal(unknown.overall_goal_achieved, null); assert.equal(unknown.penalty_amount, null);
  for (const changes of [{year:"2026.5"},{half:"3"},{starts_at:"2026-02-30"},{starts_at:"2026-06-30"},{starts_at:"2026-08-01",ends_at:"2026-07-01"},{target_sessions:"0"},{target_sessions:"2.5"},{target_sessions:"6"},{target_minutes:"0"},{penalty_amount:"-1"},{starts_at:""},{ends_at:""},{goal_proof_achieved:"true",goal_proof_date:"2027-12-01"},{partial_week_policy:"prorate"}]) {
    assert.throws(() => parseParticipationInput(form(changes)), JSON.stringify(changes));
  }
  assert.equal(parseParticipationInput(form({penalty_amount:"0"})).penalty_amount, 0);
});

test("automatic semester ends are server-derived while explicit early and legacy ends remain validated", () => {
  for (const [half, start, end] of [["1", "2026-04-02", "2026-06-30"], ["2", "2026-12-02", "2026-12-31"]]) {
    const parsed = parseParticipationInput(form({half, status: "confirmed", starts_at: start, end_mode: "semester", ends_at: "invalid-client-date"}));
    assert.equal(parsed.starts_at, start);
    assert.equal(parsed.ends_at, end);
    assert.equal(Object.hasOwn(parsed, "end_mode"), false, "the existing storage shape is unchanged");
  }
  const custom = {end_mode: "custom", status: "confirmed", starts_at: "2026-12-02", ends_at: "2026-12-15"};
  assert.equal(parseParticipationInput(form(custom)).ends_at, "2026-12-15");
  assert.equal(parseParticipationInput(form({...custom, end_mode: ""})).ends_at, "2026-12-15");
  assert.throws(() => parseParticipationInput(form({status: "pending", starts_at: "", ends_at: ""})), /참여 시작일/, "legacy pending input cannot bypass required participation dates");
  for (const changes of [{end_mode: "other"}, {end_mode: "custom", ends_at: ""}, {...custom, ends_at: "2026-12-01"}, {...custom, ends_at: "2027-01-01"}, {end_mode: "semester", status: "confirmed", starts_at: ""}]) {
    assert.throws(() => parseParticipationInput(form(changes)), JSON.stringify(changes));
  }
});

test("pagination loads every record and fails closed on a later page error", async () => {
  const rows = Array.from({ length: 1168 }, (_, id) => ({ id }));
  assert.deepEqual(await readAllRows(async (from, to) => ({ data: rows.slice(from, to + 1), error: null })), rows);
  await assert.rejects(readAllRows(async (from, to) => from ? { data: null, error: new Error("offline") } : { data: rows.slice(from, to + 1), error: null }), /offline/);
});
