import { test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./load-typescript.mjs";
const memberId = "00000000-0000-4000-8000-000000000001";
const p = {
  id: "p2", member_id: memberId, year: 2026, half: "2", status: "confirmed",
  starts_at: "2026-07-01", ends_at: "2026-12-26", target_sessions: 3, target_minutes: 60,
  overall_goal_achieved: true, penalty_amount: 100000, goal_proof_achieved: false,
  goal_proof_date: null, partial_week_policy: "pending",
};

// In-memory query contract double. No real Supabase client or network is imported.
function fixture(today = "2026-12-03") {
  const legacy = createLoader()("src/lib/settlement-period.ts").getSettlementPeriod;
  const calendar = createLoader()("src/lib/calendar.ts");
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
  const queries = [], signedPaths = [];
  const refreshed = [];
  let failureTable;
  let failureOperation;
  let failureMember;
  let failureError;
  const client = {
    from(table) {
      calls.push(table);
      let filters = [], offset = 0, end = Infinity, op = "select", payload, upsertOptions, single = false, columns = "*";
      const equalities = {};
      const q = {
        select(value = "*") { columns = value; return q; }, order() { return q; },
        eq(k, v) { equalities[k] = v; filters.push(r => r[k] === v); return q; },
        in(k, values) { filters.push(r => values.includes(r[k])); return q; },
        neq(k, v) { filters.push(r => r[k] !== v); return q; },
        gte(k, v) { filters.push(r => r[k] >= v); return q; },
        lte(k, v) { filters.push(r => r[k] <= v); return q; },
        lt(k, v) { filters.push(r => r[k] < v); return q; },
        range(a, b) { offset = a; end = b; return q; }, limit(n) { end = n - 1; return q; },
        single() { single = true; return q; }, maybeSingle() { single = true; return q; },
        insert(value) { op = "insert"; payload = value; return q; },
        update(value) { op = "update"; payload = value; return q; },
        upsert(value, options) { op = "upsert"; payload = value; upsertOptions = options; return q; },
        delete() { op = "delete"; return q; },
        then(resolve) {
          if (failureTable === table && (!failureOperation || failureOperation === op) && (!failureMember || failureMember === payload?.member_id)) return Promise.resolve({ data: null, error: failureError ?? new Error("unavailable") }).then(resolve);
          let rows = tables[table].filter(r => filters.every(f => f(r)));
          if (op === "insert") {
            if (table === "member_participations" && tables[table].some(r => r.member_id === payload.member_id && r.year === payload.year && r.half === payload.half)) return Promise.resolve({ data: null, error: { code: "23505" } }).then(resolve);
            rows = [{ ...payload, id: payload.id ?? "new" }]; tables[table].push(...rows);
          }
          if (op === "update") rows.forEach(r => Object.assign(r, payload));
          if (op === "upsert") {
            rows = [];
            for (const item of Array.isArray(payload) ? payload : [payload]) {
              const existing = tables[table].find(row => row.member_id === item.member_id && row.week_start === item.week_start);
              if (existing && upsertOptions?.ignoreDuplicates) continue;
              if (existing) {
                Object.assign(existing, item);
                rows.push(existing);
              } else {
                const inserted = { ...item, id: `new-exception-${tables[table].length}` };
                tables[table].push(inserted);
                rows.push(inserted);
              }
            }
          }
          if (op === "delete") tables[table] = tables[table].filter(row => !rows.includes(row));
          rows = rows.slice(offset, end + 1);
          queries.push({table, columns, equalities: {...equalities}, offset, rows: rows.length});
          if (columns !== "*") rows = rows.map(row => Object.fromEntries(columns.split(/,(?![^()]*\))/).map(column => column.trim()).flatMap(column => {
            const key = column.split("(")[0];
            if (table === "members" && key === "member_participations") return [[key, tables.member_participations.filter(p => p.member_id === row.id).map(({year,half}) => ({year,half}))]];
            return Object.hasOwn(row,key) ? [[key,row[key]]] : [];
          })));
          return Promise.resolve({ data: structuredClone(single ? rows[0] ?? null : rows), error: null }).then(resolve);
        },
      };
      return q;
    },
    storage: { from: () => ({ createSignedUrls: async paths => {
      signedPaths.push(...paths);
      return failureTable === "storage" ? {data:null,error:new Error("storage unavailable")}
        : { data: paths.map(path => ({ path, signedUrl: `https://fixture.invalid/${path}` })), error: null };
    } }) },
  };
  const load = createLoader({
    "@/lib/calendar": { ...calendar, todayYmd: date => date ? calendar.todayYmd(date) : today },
    "@/lib/supabase-server": { createSupabaseAdmin: () => client, isSupabaseReady: () => true },
    "@/lib/require-admin": { requireAdmin: async () => {} },
    "next/cache": { revalidatePath: path => refreshed.push(path) },
  });
  return { tables, calls, queries, signedPaths, refreshed, load, setToday: value => { today = value; }, fail: (table, operation, member, error) => { failureTable = table; failureOperation = operation; failureMember = member; failureError = error; } };
}

test("dashboard goal streak requires every one of the latest three weeks and leaves current-week totals unchanged", async () => {
  const f = fixture(), data = f.load("src/lib/data.ts");
  f.tables.member_participations = [{...p,target_sessions:2}];
  const source = f.tables.workout_sessions[0];
  const dates = ["2026-07-01","2026-07-02","2026-07-06","2026-07-07","2026-07-13","2026-07-14","2026-07-20","2026-07-21","2026-07-27"];
  f.tables.workout_sessions = dates.map((date,index)=>({...source,id:`streak-${index}`,workout_date:date}));
  const snapshot = structuredClone(f.tables);
  const dashboard = await data.getDashboardData("2026-07-19");
  assert.deepEqual(dashboard.goalStreak,{weeks:3,memberCount:1,members:[{id:memberId,name:"가상 회원"}]});
  assert.equal(dashboard.totals.recordedWorkouts,2);
  assert.equal(dashboard.totals.recordedMinutes,120);
  assert.equal(dashboard.totals.workouts,2);
  assert.equal(dashboard.recent.length,2);
  assert.equal(dashboard.dailyActivity.reduce((sum,day)=>sum+day.count,0),2);
  const html = await dashboardHtml(dashboard);
  assert.match(html,/연속 목표 달성 회원/);
  assert.match(html,/3주 연속으로 목표를 지키고 있어요/);
  assert.doesNotMatch(html,/확정 참여 회원/);
  assert.deepEqual(f.tables,snapshot);
  for (const missing of ["2026-07-07","2026-07-14","2026-07-21"]) {
    f.tables.workout_sessions = snapshot.workout_sessions.filter(w=>w.workout_date!==missing);
    assert.equal((await data.getDashboardData("2026-07-19")).goalStreak.memberCount,0,missing);
  }
  assert.match(await dashboardHtml(await data.getDashboardData("2026-07-19")),/아직 3주 연속 달성한 회원은 없어요/);
});

test("dashboard goal streak breaks on exclusions, entry exemptions, unknown goals and unresolved individual end weeks", async () => {
  const f = fixture(), data = f.load("src/lib/data.ts");
  const participation = {...p,target_sessions:1};
  f.tables.member_participations = [participation];
  const source = f.tables.workout_sessions[0];
  f.tables.workout_sessions = ["2026-07-06","2026-07-13","2026-07-20"].map((date,index)=>({...source,id:String(index),workout_date:date}));
  assert.equal((await data.getDashboardData("2026-07-19")).goalStreak.memberCount,1);
  f.tables.weekly_exceptions = [{member_id:memberId,week_start:"2026-07-12"}];
  const excluded = await data.getDashboardData("2026-07-19");
  assert.equal(excluded.goalStreak.memberCount,0);
  assert.deepEqual(excluded.exceptions,[],"past exclusions must not appear in the selected-week list");
  assert.equal(excluded.memberProgress[0].status,"complete");
  f.tables.weekly_exceptions = [];
  for (const changes of [
    {starts_at:"2026-07-06"}, {starts_at:"2026-07-12"}, {target_sessions:null}, {target_minutes:null},
    {status:"pending"}, {starts_at:null}, {ends_at:"2026-07-22",partial_week_policy:"pending"},
  ]) {
    f.tables.member_participations = [{...participation,...changes}];
    assert.equal((await data.getDashboardData("2026-07-19")).goalStreak.memberCount,0,JSON.stringify(changes));
  }
  f.tables.member_participations = [{...participation,ends_at:"2026-07-22",partial_week_policy:"full"}];
  assert.equal((await data.getDashboardData("2026-07-19")).goalStreak.memberCount,1);
});

test("dashboard goal streak stays within the selected semester and counts a Monday opening week normally", async () => {
  const f = fixture(), data = f.load("src/lib/data.ts");
  const schedule = f.tables.operation_periods.find(period=>period.year===2026&&period.half==="2");
  Object.assign(schedule,{starts_at:"2026-07-20",ends_at:"2026-12-12",workout_proof_ends_at:"2026-12-12"});
  f.tables.member_participations = [{...p,starts_at:"2026-07-20",ends_at:"2026-12-12",target_sessions:1}];
  const source = f.tables.workout_sessions[0];
  f.tables.workout_sessions = ["2026-07-13","2026-07-19","2026-07-20","2026-07-27","2026-08-03","2026-08-10"]
    .map((date,index)=>({...source,id:String(index),workout_date:date}));
  const period = (await data.listParticipations(2026,"2"))[0].period;
  assert.equal((await data.getDashboardData("2026-07-19",period)).goalStreak.memberCount,0);
  assert.equal((await data.getDashboardData("2026-07-26",period)).goalStreak.memberCount,0,"prior-semester records cannot extend a streak");
  assert.equal((await data.getDashboardData("2026-08-02",period)).goalStreak.memberCount,1);
  assert.equal((await data.getDashboardData("2026-08-09",period)).goalStreak.memberCount,1,"longer streaks still qualify");
  f.tables.workout_sessions = f.tables.workout_sessions.filter(w=>w.workout_date!=="2026-07-20");
  assert.equal((await data.getDashboardData("2026-08-02",period)).goalStreak.memberCount,0,"Sunday before the Monday opening does not count");
  assert.equal((await data.getDashboardData("2026-08-09",period)).goalStreak.memberCount,1,"weeks before the three-week window do not affect it");
});

test("dashboard goal streak history paginates and reads only candidate members without signing proofs", async () => {
  const f = fixture(), data = f.load("src/lib/data.ts");
  f.tables.member_participations = [{...p,target_sessions:1}];
  const source = f.tables.workout_sessions[0];
  f.tables.workout_sessions = [
    ...Array.from({length:501},(_,index)=>({...source,id:`history-${index}`,workout_date:"2026-07-06"})),
    {...source,id:"second",workout_date:"2026-07-13"}, {...source,id:"selected",workout_date:"2026-07-20"},
    {...source,id:"unrelated",member_id:"nonparticipant",workout_date:"2026-07-06"},
  ];
  const period = (await data.listParticipations(2026,"2"))[0].period;
  const dashboard = await data.getDashboardData("2026-07-19",period);
  assert.deepEqual(dashboard.goalStreak,{weeks:3,memberCount:1,members:[{id:memberId,name:"가상 회원"}]});
  assert.equal(dashboard.totals.recordedWorkouts,1);
  const historyQueries = f.queries.filter(q=>q.table==="workout_sessions"&&q.columns==="member_id,workout_date,duration_minutes");
  assert.equal(historyQueries.reduce((sum,query)=>sum+query.rows,0),502);
  assert.ok(historyQueries.some(query=>query.offset===500));
  assert.deepEqual(f.signedPaths,[]);
});

test("dashboard goal streak roster contains only qualifying names in Korean name order and matches its count", async () => {
  const f = fixture(), data = f.load("src/lib/data.ts");
  f.tables.members = [{id:memberId,name:"나래",gender:"F"},{id:"first",name:"가람",gender:"M"},{id:"pending",name:"다온"}];
  f.tables.member_participations = f.tables.members.map(member=>({...p,id:member.id,member_id:member.id,target_sessions:member.id==="pending"?null:1}));
  const source = f.tables.workout_sessions[0];
  f.tables.workout_sessions = f.tables.members.flatMap(member=>["2026-07-06","2026-07-13","2026-07-20"]
    .map(date=>({...source,id:`${member.id}-${date}`,member_id:member.id,workout_date:date})));
  const result = await data.getDashboardData("2026-07-19");
  assert.deepEqual(result.goalStreak,{weeks:3,memberCount:2,members:[{id:"first",name:"가람"},{id:memberId,name:"나래"}]});
  f.tables.weekly_exceptions = [{member_id:"first",week_start:"2026-07-12"}];
  const excluded = await data.getDashboardData("2026-07-19");
  assert.deepEqual(excluded.goalStreak.members,[{id:memberId,name:"나래"}]);
  assert.equal(excluded.goalStreak.memberCount,excluded.goalStreak.members.length);
});

test("dashboard omits proof signing and private proof fields while record management retains them", async () => {
  const f = fixture(), data = f.load("src/lib/data.ts");
  f.fail("storage");
  const dashboard = await data.getDashboardData("2026-07-05");
  assert.equal(dashboard.totals.workouts, 1);
  assert.equal(dashboard.recent[0].members.name, "가상 회원");
  for (const field of ["start_image_path", "end_image_path", "start_image_url", "end_image_url", "notes"]) assert.equal(field in dashboard.recent[0], false);
  assert.equal(f.signedPaths.length, 0);
  await assert.rejects(data.listWorkoutsForWeek("2026-07-05"), /storage unavailable/);
  assert.equal(f.signedPaths.length, 2);
  f.fail(undefined);
  const records = await data.listWorkoutsForWeek("2026-07-05");
  assert.equal(records[0].notes, "기존 메모");
  assert.equal(records[0].start_image_url, "https://fixture.invalid/original/start.jpg");
});

test("penalty range closes weeks in Korean time and includes the final partial operating week only after its end", () => {
  const f = fixture(), data = f.load("src/lib/data.ts");
  const calendar = createLoader()("src/lib/calendar.ts");
  const period = { ...createLoader()("src/lib/settlement-period.ts").getSettlementPeriod(2026, "2"),
    startsAt: "2026-07-20", endsAt: "2026-12-12", workoutProofEndsAt: "2026-12-12" };
  for (const [today, expected] of [
    ["2026-07-01", "2026-07-19"], ["2026-07-20", "2026-07-19"],
    [calendar.todayYmd(new Date("2026-07-25T14:59:59Z")), "2026-07-19"],
    [calendar.todayYmd(new Date("2026-07-25T15:00:00Z")), "2026-07-25"],
    ["2026-12-03", "2026-11-28"], ["2026-12-12", "2026-12-05"],
    ["2026-12-13", "2026-12-12"], ["2027-01-01", "2026-12-12"],
  ]) {
    f.setToday(today);
    const range = data.getHalfYearRange(2026, "2", period);
    assert.equal(range.from, "2026-07-20");
    assert.equal(range.to, expected, today);
  }
  const partialEnd = { ...period, endsAt: "2026-12-10", workoutProofEndsAt: "2026-12-10" };
  f.setToday("2026-12-10");
  assert.equal(data.getHalfYearRange(2026, "2", partialEnd).to, "2026-12-05");
  f.setToday("2026-12-11");
  assert.equal(data.getHalfYearRange(2026, "2", partialEnd).to, "2026-12-10");
});

test("automatic penalty totals omit open and future weeks, activities and exclusions without changing stored records", async () => {
  const f = fixture("2026-07-30"), data = f.load("src/lib/data.ts");
  Object.assign(f.tables.operation_periods.find(period => period.year === 2026 && period.half === "2"), {
    starts_at: "2026-07-20", ends_at: "2026-12-12", workout_proof_ends_at: "2026-12-12",
  });
  f.tables.member_participations = [{ ...p, starts_at: "2026-07-20", ends_at: "2026-12-12", target_sessions: 1, overall_goal_achieved: null }];
  const source = f.tables.workout_sessions[0];
  f.tables.workout_sessions = ["2026-07-27", "2026-08-03"].map(date => ({ ...source, id: date, workout_date: date }));
  f.tables.weekly_exceptions = [{ member_id: memberId, week_start: "2026-07-26" }, { member_id: memberId, week_start: "2026-08-02" }];
  const original = structuredClone(f.tables);
  const result = await data.getSelectedPenaltyDocumentData({ year: "2026", half: "2", weekStart: "2026-12-06" }, memberId);
  assert.equal(result.range.to, "2026-07-25");
  assert.deepEqual(result.selectedSummary.shortfallWeekStarts, ["2026-07-19"]);
  assert.equal(result.selectedSummary.totalFineAmount, 10000);
  assert.equal(result.selectedSummary.targetSessionsTotal, 1);
  assert.equal(result.selectedSummary.completedSessionsTotal, 0);
  assert.equal(result.selectedSummary.excusedWeeks, 0);
  f.setToday("2026-08-02");
  const next = await data.getSelectedPenaltyDocumentData({ year: "2026", half: "2" }, memberId);
  assert.equal(next.range.to, "2026-08-01");
  assert.equal(next.selectedSummary.completedSessionsTotal, 1);
  assert.equal(next.selectedSummary.excusedWeeks, 1);
  assert.equal(next.selectedSummary.totalFineAmount, 10000);
  for (const today of ["2026-07-01", "2026-07-25"]) {
    f.setToday(today);
    const empty = await data.getSelectedPenaltyDocumentData({ year: "2026", half: "2" }, memberId);
    assert.deepEqual(empty.selectedSummary.weeks, []);
    assert.equal(empty.selectedSummary.totalFineAmount, null);
    assert.equal(empty.selectedSummary.completedSessionsTotal, 0);
  }
  assert.deepEqual(f.tables, original);
});

test("selected penalty document matches the bulk result across periods, fallback members, and pending decisions", async () => {
  const f = fixture(), data = f.load("src/lib/data.ts");
  f.tables.members.push({id:"pending",name:"미확정 회원",gender:null,created_at:"2026-01-01"}, {id:"other-half",name:"다른 반기",gender:null,created_at:"2026-01-01"});
  f.tables.member_participations.push({...p,id:"pending",member_id:"pending",status:"pending",starts_at:null,ends_at:null,target_sessions:null}, {...p,id:"other-half",member_id:"other-half",half:"1"});
  f.tables.member_participations[0].legacy_final_goal = {title:"보존할 기존 목표"};
  f.tables.member_participations[0].personal_goals = [{id:"goal",type:"practice",weekly_sessions:2,minutes_per_session:30}];
  f.tables.weekly_exceptions.push({id:"excluded",member_id:memberId,week_start:"2026-07-12"});
  for (const half of ["1","2"]) for (const today of ["2026-07-12","2026-07-19","2026-12-03"]) {
    f.setToday(today);
    const bulk = await data.getPenaltyDocumentData(2026,half);
    for (const requested of [undefined,"invalid","nonparticipant","other-half",memberId,"pending"]) {
      const before = f.queries.length;
      const result = await data.getSelectedPenaltyDocumentData({year:"2026",half},requested);
      const expected = bulk.summaries.find(row=>row.member.id===requested) ?? bulk.summaries[0];
      assert.deepEqual(result.selectedSummary,expected);
      assert.deepEqual(result.members.map(({id,name})=>({id,name})),bulk.summaries.map(({member:{id,name}})=>({id,name})));
      assert.deepEqual(result.range,bulk.range);
      const details = f.queries.slice(before).filter(q=>["workout_sessions","weekly_exceptions","member_participations"].includes(q.table));
      assert.ok(details.every(q=>q.equalities.member_id===expected.member.id));
    }
  }
  const bulkQueries = f.queries.filter(q=>q.table==="member_participations"&&q.equalities.member_id===undefined);
  assert.ok(bulkQueries.every(q=>q.equalities.year===2026&&["1","2"].includes(q.equalities.half)));
});

test("selected document and lightweight participation queries retain pagination and propagate failures", async () => {
  const f = fixture(), data = f.load("src/lib/data.ts");
  const workout=f.tables.workout_sessions[0];
  f.tables.workout_sessions=Array.from({length:501},(_,i)=>({...workout,id:String(i)}));
  const result=await data.getSelectedPenaltyDocumentData({year:"2026",half:"2"},memberId);
  assert.equal(result.selectedSummary.completedSessionsTotal,501);
  assert.ok(f.queries.some(q=>q.table==="workout_sessions"&&q.offset===500));
  const all=await data.listParticipations();
  assert.deepEqual(await data.listParticipationWindows(),all.map(({member_id,year,half,status,starts_at,ends_at,period})=>({member_id,year,half,status,starts_at,ends_at,period})));
  assert.deepEqual(await data.listParticipationPeriods(),all.map(({year,half,period})=>({year,half,period})));
  for (const table of ["members","member_participations","weekly_exceptions","workout_sessions","operation_periods"]) {
    f.fail(table);
    await assert.rejects(data.getSelectedPenaltyDocumentData({year:"2026",half:"2"}),/unavailable/);
  }
  f.fail(undefined);
  f.tables.member_participations=[];
  f.calls.length=0;
  const empty=await data.getSelectedPenaltyDocumentData({year:"2026",half:"2"},"bad");
  assert.equal(empty.selectedSummary,null);
  assert.deepEqual(empty.members,[]);
  assert.equal(f.calls.includes("workout_sessions"),false);
  f.tables.operation_periods=[];
  assert.equal(await data.getSelectedPenaltyDocumentData({}),null);
});

test("lightweight participation and document pickers do not truncate beyond 500 rows", async () => {
  const f=fixture(), data=f.load("src/lib/data.ts");
  f.tables.members=Array.from({length:501},(_,i)=>({id:`member-${i}`,name:`회원 ${i}`,gender:null,created_at:"2026-01-01"}));
  f.tables.member_participations=f.tables.members.map(member=>({...p,id:member.id,member_id:member.id}));
  assert.equal((await data.listParticipationWindows()).length,501);
  assert.equal((await data.listParticipationPeriods()).length,501);
  const selected=await data.getSelectedPenaltyDocumentData({year:"2026",half:"2"},"member-500");
  assert.equal(selected.members.length,501);
  assert.equal(selected.selectedSummary.member.id,"member-500");
  assert.equal(selected.selectedSummary.completedSessionsTotal,0);
  assert.ok(f.queries.some(q=>q.table==="members"&&q.offset===500));
  assert.ok(f.queries.some(q=>q.table==="member_participations"&&q.offset===500));
});

test("weekly exception options and registered rows contain only the selected semester members", async () => {
  const f = fixture();
  f.tables.members.push(...["first-only", "second-only", "next-year"].map(id => ({ id, name: id })));
  f.tables.member_participations.push(
    {...p, id: "first-only", member_id: "first-only", half: "1"},
    {...p, id: "second-only", member_id: "second-only", status: "pending"},
    {...p, id: "next-year", member_id: "next-year", year: 2027},
  );
  for (const [half, week, expected] of [
    ["1", "2026-02-01", [memberId, "first-only"]],
    ["2", "2026-07-05", [memberId, "second-only"]],
  ]) {
    f.tables.weekly_exceptions = f.tables.members.map(member => ({member_id: member.id, week_start: week}));
    const page = await f.load("src/app/weekly-exceptions/page.tsx").default({searchParams: Promise.resolve({year: "2026", half, week})});
    const manager = page.props.children.at(-1);
    assert.deepEqual(manager.props.members.map(row => row.id), expected);
    assert.deepEqual(manager.props.exceptions.map(row => row.member_id), expected);
    assert.equal(manager.props.period.half, half);
    assert.equal(f.tables.weekly_exceptions.length, f.tables.members.length, "existing exceptions must remain stored");
  }
  f.tables.member_participations = [];
  const emptyPage = await f.load("src/app/weekly-exceptions/page.tsx").default({searchParams: Promise.resolve({year: "2026", half: "2", week: "2026-07-05"})});
  assert.deepEqual(emptyPage.props.children.at(-1).props.members, []);
  assert.deepEqual(emptyPage.props.children.at(-1).props.exceptions, []);
});

function weeklyExceptionForm(changes = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries({member_id: memberId, year: "2026", half: "2", period_revision: "v1", week_start: "2026-07-05", reason: "출장", ...changes})) form.set(key, value);
  return form;
}

test("weekly exception actions reject other semesters, missing participation and stale schedules before writes", async () => {
  for (const changes of [
    {member_id: "nonparticipant"}, {year: "2027"}, {half: "1"}, {year: "2041"},
    {year: "", half: ""}, {week_start: "2026-12-28"}, {week_start: "2026-02-01"}, {period_revision: "old"},
  ]) {
    for (const actionName of ["upsertWeeklyExceptionAction", "deleteWeeklyExceptionAction"]) {
      const f = fixture();
      const result = await f.load("src/app/weekly-exceptions/actions.ts")[actionName]({}, weeklyExceptionForm(changes));
      assert.equal(result.ok, false, `${actionName}: ${JSON.stringify(changes)}`);
      assert.equal(f.calls.includes("weekly_exceptions"), false);
      assert.equal(f.refreshed.length, 0);
    }
  }
  const f = fixture(); f.fail("member_participations");
  assert.equal((await f.load("src/app/weekly-exceptions/actions.ts").upsertWeeklyExceptionAction({}, weeklyExceptionForm())).ok, false);
  assert.equal(f.calls.includes("weekly_exceptions"), false);
});

test("weekly exception actions accept selected-period members including pending and a partial opening week", async () => {
  const f = fixture();
  f.tables.operation_periods.find(row => row.year === 2026 && row.half === "2").starts_at = "2026-07-20";
  f.tables.member_participations[0].status = "pending";
  const actions = f.load("src/app/weekly-exceptions/actions.ts");
  const form = weeklyExceptionForm({week_start: "2026-07-19"});
  assert.equal((await actions.upsertWeeklyExceptionAction({}, form)).ok, true);
  assert.deepEqual(f.tables.weekly_exceptions.map(({member_id, week_start, reason}) => ({member_id, week_start, reason})), [{member_id: memberId, week_start: "2026-07-19", reason: "출장"}]);
  assert.equal((await actions.deleteWeeklyExceptionAction({}, form)).ok, true);
  assert.equal(f.tables.weekly_exceptions.length, 0);
  for (const path of ["/", "/members", "/workouts", "/workout-records", "/weekly-exceptions", "/penalty-documents"]) assert.ok(f.refreshed.includes(path));
});

test("all weekly exceptions include only selected-semester members and preserve existing reasons on retries", async () => {
  const f = fixture();
  f.tables.member_participations.push(
    {...p, id: "pending", member_id: "pending", status: "pending"},
    {...p, id: "first-only", member_id: "first-only", half: "1"},
    {...p, id: "next-year", member_id: "next-year", year: 2027},
  );
  f.tables.weekly_exceptions = [
    {id: "existing", member_id: memberId, week_start: "2026-07-05", reason: "기존 개별 사유"},
    {id: "other-week", member_id: "pending", week_start: "2026-07-12", reason: "다른 주차"},
    {id: "other-half", member_id: "first-only", week_start: "2026-07-05", reason: "다른 반기"},
  ];
  const before = structuredClone(f.tables);
  const action = f.load("src/app/weekly-exceptions/actions.ts").upsertWeeklyExceptionAction;
  const form = weeklyExceptionForm({member_id: "all", reason: "공통 사유"});
  const result = await action({}, form);
  assert.equal(result.ok, true);
  assert.match(result.message, /^1명을/);
  assert.deepEqual(f.tables.weekly_exceptions.slice(0, 3), before.weekly_exceptions);
  assert.deepEqual(f.tables.weekly_exceptions.slice(3).map(({member_id, week_start, reason}) => ({member_id, week_start, reason})),
    [{member_id: "pending", week_start: "2026-07-05", reason: "공통 사유"}]);
  for (const table of ["members", "member_participations", "weekly_goals", "workout_sessions", "operation_periods"]) assert.deepEqual(f.tables[table], before[table]);
  const after = structuredClone(f.tables);
  const retry = await action({}, weeklyExceptionForm({member_id: "all", reason: "덮어쓰면 안 되는 사유"}));
  assert.equal(retry.ok, true);
  assert.match(retry.message, /모든 회원이 이미 제외/);
  assert.deepEqual(f.tables, after);
  for (const path of ["/", "/members", "/workouts", "/workout-records", "/weekly-exceptions", "/penalty-documents"]) assert.ok(f.refreshed.includes(path));
});

test("all weekly exceptions validate the schedule, empty roster and lookup failures before any write", async () => {
  for (const changes of [
    {year: "2041"}, {year: "", half: ""}, {half: "1"}, {period_revision: "old"},
    {week_start: "2026-02-01"}, {week_start: "2026-07-06"}, {week_start: "invalid"},
  ]) {
    const f = fixture();
    const result = await f.load("src/app/weekly-exceptions/actions.ts").upsertWeeklyExceptionAction({}, weeklyExceptionForm({member_id: "all", ...changes}));
    assert.equal(result.ok, false, JSON.stringify(changes));
    assert.equal(f.calls.includes("weekly_exceptions"), false);
    assert.deepEqual(f.refreshed, []);
  }
  for (const failure of ["empty", "member_participations", "weekly_exceptions"]) {
    const f = fixture();
    if (failure === "empty") f.tables.member_participations = [];
    else f.fail(failure);
    const before = structuredClone(f.tables);
    const result = await f.load("src/app/weekly-exceptions/actions.ts").upsertWeeklyExceptionAction({}, weeklyExceptionForm({member_id: "all"}));
    assert.equal(result.ok, false, failure);
    assert.deepEqual(f.tables, before);
    assert.deepEqual(f.refreshed, []);
    if (failure !== "weekly_exceptions") assert.equal(f.calls.includes("weekly_exceptions"), false);
  }
});

test("all weekly exceptions read every roster page and save a partial opening week in one batch", async () => {
  const f = fixture();
  f.tables.operation_periods.find(row => row.year === 2026 && row.half === "2").starts_at = "2026-07-20";
  f.tables.member_participations = Array.from({length: 501}, (_, index) => ({...p, id: `p-${index}`, member_id: `m-${index}`}));
  const result = await f.load("src/app/weekly-exceptions/actions.ts").upsertWeeklyExceptionAction({}, weeklyExceptionForm({member_id: "all", week_start: "2026-07-19", reason: "   "}));
  assert.equal(result.ok, true);
  assert.match(result.message, /^501명을/);
  assert.equal(f.tables.weekly_exceptions.length, 501);
  assert.ok(f.tables.weekly_exceptions.every(row => row.week_start === "2026-07-19" && row.reason === null));
  assert.equal(f.calls.filter(table => table === "weekly_exceptions").length, 1);
  assert.ok(f.queries.some(query => query.table === "member_participations" && query.offset === 500));
});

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

test("period record lookup preserves valid, malformed and unknown member filter results within the semester", async () => {
  for (const requested of ["", memberId, "invalid", "00000000-0000-4000-8000-000000000099"]) {
    const f = fixture(), data = f.load("src/lib/data.ts");
    const expectedId = f.tables.members.some(member => member.id === requested) ? requested : "";
    const expected = await data.listWorkoutsForWeek("2026-07-05", expectedId || undefined);
    const period = (await f.load("src/lib/operation-periods-server.ts").listOperationPeriods()).find(row => row.year === 2026 && row.half === "2");
    const actual = await data.getWorkoutRecordsData(period, "2026-07-05", requested);
    assert.equal(actual.selectedMemberId, expectedId);
    assert.deepEqual(actual.workouts, expected);
  }
});

test("record queries restrict members and dates before signing proof URLs, including partial boundary weeks", async () => {
  const f = fixture(), data = f.load("src/lib/data.ts");
  const firstOnly = "00000000-0000-4000-8000-000000000002", nextYear = "00000000-0000-4000-8000-000000000003", pending = "00000000-0000-4000-8000-000000000004";
  f.tables.members.push(...[firstOnly, nextYear, pending].map(id => ({id, name:id})));
  f.tables.member_participations.push(
    {...p, id:"first-only", member_id:firstOnly, half:"1"},
    {...p, id:"next-year", member_id:nextYear, year:2027},
    {...p, id:"pending", member_id:pending, status:"pending"},
  );
  Object.assign(f.tables.operation_periods.find(row => row.year === 2026 && row.half === "2"), {starts_at:"2026-07-20", ends_at:"2026-12-10"});
  const period = (await f.load("src/lib/operation-periods-server.ts").listOperationPeriods()).find(row => row.year === 2026 && row.half === "2");
  const original = f.tables.workout_sessions[0];
  f.tables.workout_sessions = [
    ...["2026-07-19", "2026-07-20", "2026-07-25", "2026-12-10", "2026-12-11"].map(date => ({...original,id:date,workout_date:date})),
    ...[firstOnly, nextYear, pending].map(id => ({...original,id,member_id:id,workout_date:"2026-07-21"})),
  ];
  for (const requested of ["", firstOnly, nextYear, "bad"]) {
    const result = await data.getWorkoutRecordsData(period, "2026-07-19", requested);
    assert.deepEqual(result.members.map(row => row.id), [memberId, pending]);
    assert.equal(result.selectedMemberId, "");
    assert.deepEqual(result.workouts.map(row => row.id), ["2026-07-20", "2026-07-25", pending]);
  }
  const selected = await data.getWorkoutRecordsData(period, "2026-07-19", pending);
  assert.equal(selected.selectedMemberId, pending);
  assert.deepEqual(selected.workouts.map(row => row.id), [pending]);
  assert.deepEqual((await data.getWorkoutRecordsData(period, "2026-12-06", "")).workouts.map(row => row.id), ["2026-12-10"]);
  for (const week of ["2026-02-01", "2026-07-20", "2026-02-30"]) await assert.rejects(data.getWorkoutRecordsData(period, week, ""));

  f.tables.workout_sessions = Array.from({length:501}, (_,index) => ({...original,id:String(index),workout_date:"2026-07-20"}));
  assert.equal((await data.getWorkoutRecordsData(period, "2026-07-19", "")).workouts.length, 501);
  f.tables.member_participations = f.tables.member_participations.filter(row => row.half !== "2" || row.year !== 2026);
  const before = f.calls.filter(table => table === "workout_sessions").length;
  assert.deepEqual(await data.getWorkoutRecordsData(period, "2026-07-19", memberId), {members:[],workouts:[],selectedMemberId:""});
  assert.equal(f.calls.filter(table => table === "workout_sessions").length, before);
  f.fail("member_participations");
  await assert.rejects(data.getWorkoutRecordsData(period, "2026-07-19", ""), /unavailable/);
});

test("data queries use selected participation only, preserving old records and images", async () => {
  const f = fixture("2026-07-12"), data = f.load("src/lib/data.ts");
  const result = await data.getPenaltyDocumentData(2026, "2");
  assert.equal(result.summaries.length, 1); assert.equal(result.summaries[0].weeklyTargetSessions, 3);
  assert.equal(result.summaries[0].weeklyFineAmount, 20000); // Opening partial week and the next week both count.
  assert.equal(result.range.to, "2026-07-11");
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
    "@/lib/calendar": { ...createLoader()("src/lib/calendar.ts"), todayYmd: () => "2026-07-05" },
    "@/lib/operation-periods-server": { listOperationPeriods: async () => dashboard.periods },
    "@/lib/data": { COMMUNITY_START_WEEK: "2026-02-01", getCurrentWeekStart: () => "2026-07-05", getDashboardData: async () => dashboard },
  });
  return renderToStaticMarkup(await load("src/app/page.tsx").default({ searchParams: Promise.resolve(params) }));
}

test("dashboard selected semester excludes other members and boundary dates from all aggregates", async () => {
  const f = fixture();
  f.tables.member_participations = [
    {...p,id:"first",year:2027,half:"1",starts_at:"2027-01-01",ends_at:"2027-06-30",target_sessions:1,partial_week_policy:"full"},
    {...p,id:"second",year:2027,half:"2",starts_at:"2027-07-01",ends_at:"2027-12-31",target_sessions:1,partial_week_policy:"full"},
    {...p,id:"first-only",member_id:"nonparticipant",year:2027,half:"1",starts_at:"2027-01-01",ends_at:"2027-06-30",target_sessions:1,partial_week_policy:"full"},
  ];
  const source=f.tables.workout_sessions[0];
  f.tables.workout_sessions=[
    {...source,id:"first-date",workout_date:"2027-06-28"},
    {...source,id:"second-date",workout_date:"2027-07-01"},
    {...source,id:"wrong-member",member_id:"nonparticipant",workout_date:"2027-07-01"},
  ];
  const data=f.load("src/lib/data.ts");
  const original=structuredClone(f.tables);
  const all=await data.getDashboardData("2027-06-27");
  const period=all.periods.find(p=>p.year===2027&&p.half==="2");
  const scoped=await data.getDashboardData("2027-06-27",period);
  assert.equal(scoped.displayRows.length,1);
  assert.equal(scoped.displayRows[0].participation.id,"second");
  assert.equal(scoped.totals.recordedWorkouts,1);
  assert.equal(scoped.totals.recordedMinutes,60);
  assert.equal(scoped.totals.recordedMembers,1);
  assert.equal(scoped.totals.workouts,1);
  assert.deepEqual(scoped.recent.map(w=>w.id),["second-date"]);
  assert.deepEqual(scoped.dailyActivity.map(d=>d.count),[0,0,0,0,1,0,0]);
  await assert.rejects(data.getDashboardData("2027-01-03",period),/운영 기간의 주차/);
  assert.deepEqual(f.tables,original);
});

test("dashboard uses only column sorting and keeps week, status, and pending rows in all members", async () => {
  const f = fixture();
  const dashboard = await f.load("src/lib/data.ts").getDashboardData("2026-07-05");
  const base = dashboard.displayRows[0];
  dashboard.displayRows = [
    {...base, member: {...base.member, name: "정렬가"}, recordedMinutes: 10},
    {...base, participation: {...base.participation, id: "second"}, member: {...base.member, name: "정렬나"}, recordedMinutes: 120},
    {...base, participation: {...base.participation, id: "pending"}, member: {...base.member, name: "정렬다"}, targetSessions: null, recordedMinutes: 500},
  ];
  const html = await dashboardHtml(dashboard, {week: "2026-07-05", status: "in_progress", sort: "name_desc"});
  const table = html.match(/<table class="weekly-member-table">([\s\S]*?)<\/table>/)[1];
  assert.ok(table.indexOf("정렬나") < table.indexOf("정렬가"));
  assert.doesNotMatch(table, /정렬다/);
  assert.equal((table.match(/aria-sort="descending"/g) ?? []).length, 1);
  assert.match(table, /week=2026-07-05&amp;sort=name_asc&amp;status=in_progress/);
  assert.doesNotMatch(table, /sort=(?:progress|target|day[0-6]|done|minutes)_(?:asc|desc)/);
  assert.match(html, /year=2026&amp;half=2&amp;sort=name_desc&amp;status=in_progress&amp;week=2026-07-05/);
  assert.match(html, /week=2026-07-05&amp;sort=name_desc&amp;status=complete/);
  assert.doesNotMatch(html, /dashboard-week|class="weekly-picker"/);
  assert.doesNotMatch(html, /dashboard-sort|class="weekly-sort"|status=pending/);
  const tabs = html.match(/<nav class="weekly-status-tabs"[\s\S]*?<\/nav>/)[0];
  assert.doesNotMatch(tabs, /확인 필요/);
  for (const label of ["전체", "진행 중", "달성", "주간 제외"]) assert.ok(tabs.includes(label));
  const legacyPending = await dashboardHtml(dashboard, {week: "2026-07-05", status: "pending", sort: "name_desc"});
  const allTable = legacyPending.match(/<table class="weekly-member-table">([\s\S]*?)<\/table>/)[1];
  for (const name of ["정렬가", "정렬나", "정렬다"]) assert.ok(allTable.includes(name));
  assert.match(allTable, /week=2026-07-05&amp;sort=name_asc&amp;status=all/);
  for (const sort of [undefined,"attention","unknown_desc"]) {
    const fallbackHtml = await dashboardHtml(dashboard,{week:"2026-07-05",sort});
    const fallbackTable = fallbackHtml.match(/<table class="weekly-member-table">([\s\S]*?)<\/table>/)[1];
    assert.ok(fallbackTable.indexOf("정렬가")<fallbackTable.indexOf("정렬나"));
    assert.ok(fallbackTable.indexOf("정렬나")<fallbackTable.indexOf("정렬다"));
    assert.match(fallbackTable,/aria-sort="ascending"/);
    assert.match(fallbackTable,/sort=name_desc&amp;status=all/);
    assert.doesNotMatch(fallbackHtml,/sort=attention/);
  }
});

test("new midweek member is excluded from achievement rates and weekly fines, with activity still visible", async () => {
  const f = fixture("2026-07-12");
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
  assert.match(html, /참여 주차 면제/);
  assert.doesNotMatch(html, /<progress|<small>%<\/small>|판정 대기/);
  const first = (await data.getPenaltyDocumentData(2026, "2")).summaries[0];
  assert.equal(first.firstWeekExemptWeeks, 1);
  assert.equal(first.weeklyFineAmount, 0);
  assert.equal(first.targetSessionsTotal, 0);
  assert.equal(first.completedSessionsTotal, 1);
  f.setToday("2026-07-19");
  const second = (await data.getPenaltyDocumentData(2026, "2")).summaries[0];
  assert.equal(second.weeklyFineAmount, 10000);
  assert.equal(second.targetSessionsTotal, 1);
  assert.deepEqual(f.tables, original);
});

test("settlement and dashboard use participation history across semesters without granting another exemption", async () => {
  const f = fixture("2026-07-05");
  Object.assign(f.tables.member_participations[0], {starts_at: "2026-07-01", partial_week_policy: "full"});
  f.tables.member_participations[1].ends_at = "2026-06-30";
  const data = f.load("src/lib/data.ts");
  const summary = (await data.getPenaltyDocumentData(2026, "2")).summaries[0];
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
  assert.match(html, /참여 정보와 목표를 확인하면 계산할 수 있어요/);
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
  assert.match(html, /확인된 1명 중 1명이 목표를 달성했어요/);
  assert.equal((html.match(/<progress /g) ?? []).length, 1);
  assert.match(html, /max="1" value="1"/);
  const filtered = await dashboardHtml(dashboard, { status: "pending", sort: "done_desc" });
  assert.equal((filtered.match(/<progress /g) ?? []).length, 1);
  assert.match(filtered, /week=2026-07-05&amp;sort=name_asc&amp;status=complete/);
});

test("dashboard propagates source failures rather than replacing them with zero counts", async () => {
  for (const table of ["member_participations", "workout_sessions", "weekly_exceptions"]) {
    const f = fixture(); f.fail(table);
    await assert.rejects(f.load("src/lib/data.ts").getDashboardData("2026-07-05"), /unavailable/);
  }
});

function participationForm(overrides = {}) {
  const form = new FormData();
  for (const [k, v] of Object.entries({ member_id: memberId, year: "2026", half: "2", status: "confirmed", starts_at: "2026-07-01", ends_at: "2026-12-26", target_sessions: "2", target_minutes: "60", overall_goal_achieved: "false", penalty_amount: "120000", goal_proof_achieved: "false", partial_week_policy: "pending", ...overrides })) form.set(k, v);
  return form;
}

test("personal goal edits are atomic with participation, retain legacy goals and never change another semester", async () => {
  const f = fixture(), actions = f.load("src/app/members/actions.ts");
  const originalGoal = {title:"체지방량 감량",value:"1",note:null};
  f.tables.member_participations[0].legacy_final_goal = originalGoal;
  const goals = [{id: "00000000-0000-4000-8000-000000000099", type: "practice", weekly_sessions: 1, minutes_per_session: 40}];
  const other = structuredClone(f.tables.member_participations[1]);
  const fields = {participation_id: "p2", overall_goal_achieved:"pending", personal_goals:JSON.stringify(goals), legacy_final_goal:'null'};
  assert.equal((await actions.saveParticipationAction({}, participationForm(fields))).ok, true);
  assert.deepEqual(f.tables.member_participations[0].personal_goals, goals);
  assert.equal(f.tables.member_participations[0].overall_goal_achieved, null);
  assert.deepEqual(f.tables.member_participations[1], other);
  assert.equal((await actions.saveParticipationAction({}, participationForm({participation_id:"p2"}))).ok, true);
  assert.deepEqual(f.tables.member_participations[0].personal_goals, goals);
  const before = structuredClone(f.tables);
  assert.equal((await actions.updateMemberAction({}, participationForm({...fields, name:"변경 금지",gender:"M",personal_goals:'[null]'}))).ok, false);
  assert.deepEqual(f.tables, before);
  f.fail("member_participations", "update");
  assert.equal((await actions.saveParticipationAction({}, participationForm({...fields,personal_goals:"[]"}))).ok, false);
  assert.deepEqual(f.tables, before);
  f.fail(undefined);
  assert.equal((await actions.saveParticipationAction({}, participationForm({...fields,personal_goals:"[]"}))).ok, true);
  assert.deepEqual(f.tables.member_participations[0].personal_goals, []);
  assert.deepEqual(f.tables.member_participations[0].legacy_final_goal, originalGoal);
});
test("saving a final decision updates the running fine without changing weekly history or other semesters", async () => {
  const f = fixture("2026-07-12"), actions = f.load("src/app/members/actions.ts"), data = f.load("src/lib/data.ts");
  const originalFirst = structuredClone(f.tables.member_participations[1]);
  const originalWorkouts = structuredClone(f.tables.workout_sessions);
  for (const [fields, final, total] of [
    [{overall_goal_achieved: "pending", penalty_amount: "", goal_proof_achieved: "pending"}, null, 20000],
    [{overall_goal_achieved: "true", penalty_amount: "", goal_proof_achieved: "pending"}, 0, 20000],
    [{overall_goal_achieved: "false", penalty_amount: "100000", goal_proof_achieved: "false"}, 100000, 120000],
    [{overall_goal_achieved: "false", penalty_amount: "100000", goal_proof_achieved: "true", goal_proof_date: "2026-12-15"}, 50000, 70000],
    [{overall_goal_achieved: "pending", goal_proof_achieved: "pending"}, null, 20000],
  ]) {
    const saved = await actions.saveParticipationAction({}, participationForm({participation_id: "p2", ...fields}));
    assert.equal(saved.ok, true);
    const summary = (await data.getPenaltyDocumentData(2026, "2")).summaries[0];
    assert.equal(summary.weeklyFineAmount, 20000); assert.equal(summary.finalFineAmount, final); assert.equal(summary.totalFineAmount, total);
    assert.deepEqual(f.tables.member_participations[1], originalFirst); assert.deepEqual(f.tables.workout_sessions, originalWorkouts);
  }
  assert.ok(f.refreshed.includes("/members")); assert.ok(f.refreshed.includes("/penalty-documents"));
});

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

function workoutForm(overrides = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries({member_id:memberId,workout_date:"2026-07-08",session_no:"2",duration_minutes:"60",exercise_type:"general",...overrides})) form.set(key,value);
  return form;
}

test("workout registration chooses the first free slot for the member and Sunday-based week without saving notes", async () => {
  const f = fixture();
  const original = structuredClone(f.tables.workout_sessions[0]);
  f.tables.workout_sessions.push(
    {...original,id:"same-week-third",session_no:3,workout_date:"2026-07-11"},
    {...original,id:"previous-week",session_no:2,workout_date:"2026-07-04"},
    {...original,id:"next-week",session_no:2,workout_date:"2026-07-12"},
    {...original,id:"other-member",member_id:"nonparticipant",session_no:2},
  );
  const before = structuredClone(f.tables.workout_sessions);
  const action = f.load("src/app/workouts/actions.ts").createWorkoutSession;
  const result = await action({},workoutForm({notes:"retired registration memo"}));
  assert.equal(result.ok,true,result.message);
  const saved = f.tables.workout_sessions.at(-1);
  assert.equal(saved.session_no,2);
  assert.equal(saved.start_image_path,"");
  assert.equal(Object.hasOwn(saved,"notes"),false);
  assert.deepEqual(f.tables.workout_sessions.slice(0,-1),before);
  const repeated = await action({},workoutForm());
  assert.equal(repeated.ok,false);
  assert.match(repeated.message,/갱신된 회차/);
  assert.equal(f.tables.workout_sessions.length,before.length+1);
  assert.ok(f.refreshed.includes("/workouts"));
});

test("automatic workout sessions fill gaps, start at one and stop after five", async () => {
  for (const [taken, expected] of [[[],1],[[1,3],2],[[1,2,3,4],5],[[1,2,3,4,5],null],[[0,6,7],1]]) {
    const f = fixture();
    const source = f.tables.workout_sessions[0];
    f.tables.workout_sessions = taken.map((session_no,index)=>({...source,id:`slot-${index}`,session_no}));
    const result = await f.load("src/app/workouts/actions.ts").createWorkoutSession({},workoutForm({session_no:String(expected??5)}));
    assert.equal(result.ok,expected!==null,result.message);
    assert.equal(f.tables.workout_sessions.length,taken.length+(expected===null?0:1));
    if(expected!==null) assert.equal(f.tables.workout_sessions.at(-1).session_no,expected);
    else assert.match(result.message,/모두 등록/);
  }
});

test("manually selected free workout slots are saved without filling earlier gaps", async () => {
  for (const session_no of ["4", "5"]) {
    const f = fixture();
    const before = structuredClone(f.tables.workout_sessions);
    const result = await f.load("src/app/workouts/actions.ts").createWorkoutSession({},workoutForm({session_no}));
    assert.equal(result.ok,true,result.message);
    assert.equal(f.tables.workout_sessions.at(-1).session_no,Number(session_no));
    assert.deepEqual(f.tables.workout_sessions.slice(0,-1),before);
  }
});

test("invalid and stale workout slots are rejected before uploading or writing", async () => {
  for (const session_no of ["","NaN","0","6","1.5","1"]) {
    const f = fixture();
    const before = structuredClone(f.tables);
    const form = workoutForm({session_no});
    form.set("start_image",new File(["fake"],"proof.png",{type:"image/png"}));
    const result = await f.load("src/app/workouts/actions.ts").createWorkoutSession({},form);
    assert.equal(result.ok,false);
    assert.match(result.message,/회차/);
    assert.deepEqual(f.tables,before);
  }
  const f = fixture();
  f.fail("workout_sessions","select");
  const result = await f.load("src/app/workouts/actions.ts").createWorkoutSession({},workoutForm());
  assert.equal(result.ok,false);
  assert.equal(f.tables.workout_sessions.length,1);
});

test("nonparticipant workout registration fails before writing any record", async () => {
  const f = fixture();
  const form = new FormData();
  for (const [k, v] of Object.entries({member_id:memberId,workout_date:"2027-01-04",session_no:"1",duration_minutes:"60",exercise_type:"general"})) form.set(k,v);
  const result = await f.load("src/app/workouts/actions.ts").createWorkoutSession({}, form);
  assert.equal(result.ok, false); assert.match(result.message, /참여/);
  assert.equal(f.tables.workout_sessions.length, 1);
});


test("retired member memos are ignored by create and update actions", async () => {
  for (const actionName of ["createMemberAction", "updateMemberAction", "saveParticipationAction"]) {
    const f = fixture();
    const creating = actionName === "createMemberAction";
    const form = participationForm({
      member_id: creating ? "00000000-0000-4000-8000-000000000099" : memberId,
      participation_id: creating ? "" : "p2", name: "검증 회원", gender: "F",
      evidence_note: "old browser payload", goal_proof_note: "old browser payload",
    });
    const result = await f.load("src/app/members/actions.ts")[actionName]({}, form);
    assert.equal(result.ok, true, result.message);
    const saved = f.tables.member_participations.find(row => row.id === result.participationId);
    assert.ok(saved);
    assert.equal(Object.hasOwn(saved, "evidence_note"), false);
    assert.equal(Object.hasOwn(saved, "goal_proof_note"), false);
    assert.equal(saved.target_sessions, 2);
    assert.equal(saved.penalty_amount, 120000);
  }
});

test("new member saves profile and goals together and retries reuse the same identity", async () => {
  const f = fixture();
  const before = structuredClone(f.tables.member_participations);
  const form = participationForm({ member_id: "00000000-0000-4000-8000-000000000002", name: "신규 가상 회원", gender: "F" });
  for (const field of ["overall_goal_achieved", "goal_proof_achieved", "goal_proof_date"]) form.delete(field);
  const result = await f.load("src/app/members/actions.ts").createMemberAction({}, form);
  assert.equal(result.ok, true);
  assert.equal(result.memberId, f.tables.members.at(-1).id);
  assert.deepEqual(f.tables.member_participations.slice(0, 2), before);
  assert.equal(f.tables.member_participations.at(-1).target_sessions, 2);
  assert.equal(f.tables.member_participations.at(-1).member_id, result.memberId);
  assert.equal(f.tables.member_participations.at(-1).penalty_amount, 120000);
  for (const field of ["overall_goal_achieved", "goal_proof_achieved", "goal_proof_date"]) assert.equal(f.tables.member_participations.at(-1)[field], null);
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

test("member saves confirm participation without a status field and cannot save pending from an old client", async () => {
  for (const actionName of ["createMemberAction", "updateMemberAction", "saveParticipationAction"]) {
    for (const status of [undefined, "pending"]) {
      const f = fixture(), creating = actionName === "createMemberAction";
      f.tables.member_participations[0].status = "pending";
      const original = structuredClone(f.tables);
      const form = participationForm({member_id: creating ? "00000000-0000-4000-8000-000000000099" : memberId,
        participation_id: creating ? "" : "p2", name: "가상 신규 회원", gender: "F", entry_mode: "semester"});
      if (status === undefined) form.delete("status"); else form.set("status", status);
      const result = await f.load("src/app/members/actions.ts")[actionName]({}, form);
      assert.equal(result.ok, true, result.message);
      assert.equal(f.tables.member_participations.find(row => row.id === result.participationId).status, "confirmed");
      assert.deepEqual(f.tables.member_participations[1], original.member_participations[1]);
      assert.deepEqual(f.tables.workout_sessions, original.workout_sessions);
      if (creating) assert.deepEqual(f.tables.member_participations[0], original.member_participations[0]);
    }
  }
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

test("entry mode round-trip exempts only the selected week, preserves goals and rejects invalid weeks before writes", async()=>{
  const f=fixture("2026-07-26"), actions=f.load("src/app/members/actions.ts"), data=f.load("src/lib/data.ts");
  const schedule=f.tables.operation_periods.find(p=>p.year===2026&&p.half==="2");
  Object.assign(schedule,{starts_at:"2026-07-20",ends_at:"2026-12-12",workout_proof_ends_at:"2026-12-12",proof_ends_at:"2026-12-12"});
  const original=structuredClone(f.tables);
  for(const entry_week of ["2026-07-19","2026-10-20","2026-12-13",""]) {
    const result=await actions.saveParticipationAction({},participationForm({participation_id:"p2",entry_mode:"midway",entry_week}));
    assert.equal(result.ok,false); assert.deepEqual(f.tables,original);
  }
  const form=participationForm({participation_id:"p2",entry_mode:"midway",entry_week:"2026-10-18",ends_at:"2026-11-01",overall_goal_achieved:"pending"});
  assert.equal((await actions.saveParticipationAction({},form)).ok,true);
  assert.equal(f.tables.member_participations[0].starts_at,"2026-10-18");
  assert.equal(f.tables.member_participations[0].ends_at,"2026-12-12");
  assert.equal((await data.getDashboardData("2026-10-18")).memberStats[0].isFirstWeekExempt,true);
  assert.equal((await data.getDashboardData("2026-10-25")).memberStats[0].isFirstWeekExempt,false);
  form.set("entry_mode","semester");
  assert.equal((await actions.saveParticipationAction({},form)).ok,true);
  const dashboard=await data.getDashboardData("2026-07-19");
  assert.equal(dashboard.memberStats[0].isFirstWeekExempt,false);
  assert.equal(dashboard.memberStats[0].targetSessions,2);
  const result=(await data.getPenaltyDocumentData(2026,"2")).summaries[0];
  assert.equal(result.weeklyFineAmount,10000); assert.equal(result.totalFineAmount,10000);
  assert.deepEqual(f.tables.member_participations[1],original.member_participations[1]);
  assert.deepEqual(f.tables.workout_sessions,original.workout_sessions); assert.deepEqual(f.tables.members,original.members);
});

test("roster transfer saves selected entry week and ignores supplied dates",async()=>{
  const f=fixture();
  const result=await f.load("src/app/members/actions.ts").addExistingMembersAction({},transferForm([{...transferRow(),entryMode:"midway",entryWeek:"2027-10-17",startsAt:"invalid",endsAt:"invalid"}]));
  assert.equal(result.ok,true);
  const added=f.tables.member_participations.at(-1);
  assert.equal(added.starts_at,"2027-10-17");assert.equal(added.ends_at,"2027-12-31");
  assert.equal((await f.load("src/lib/data.ts").getDashboardData("2027-10-17")).memberStats[0].isFirstWeekExempt,true);
});
function transferRow(id = memberId, sourceId = "p2") {
  return {memberId: id, sourceId, targetSessions: "4", targetMinutes: "50", status: "confirmed", startsAt: "2027-07-01", endsAt: "2027-12-31", overall_goal_achieved: true, penalty_amount: 999999, goal_proof_achieved: true};
}

test("roster transfer preserves identity and source, accepts goal edits and resets settlement fields", async () => {
  const f = fixture(), action = f.load("src/app/members/actions.ts").addExistingMembersAction;
  const original = structuredClone(f.tables);
  const result = await action({}, transferForm([{...transferRow(), status: "pending", endsAt: "2027-07-02"}]));
  assert.equal(result.ok, true);
  assert.equal(result.results[0].status, "created");
  const added = f.tables.member_participations.at(-1);
  assert.equal(added.member_id, memberId); assert.equal(added.year, 2027); assert.equal(added.half, "2");
  assert.equal(added.status, "confirmed");
  assert.equal(added.target_sessions, 4); assert.equal(added.target_minutes, 50);
  assert.equal(added.starts_at, "2027-07-01"); assert.equal(added.ends_at, "2027-12-31", "bulk registration always uses the selected semester end");
  for (const field of ["overall_goal_achieved", "penalty_amount", "goal_proof_achieved", "goal_proof_date"]) assert.equal(added[field], null);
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
  assert.equal(Object.hasOwn(draft, "status"), false);
  assert.equal(Object.hasOwn(draft, "overall_goal_achieved"), false);
});

test("retargeting a roster retains goals and entry mode but requires a new midway week", () => {
  const load = createLoader();
  const {getSettlementPeriod} = load("src/lib/settlement-period.ts");
  const {makeTransferDraft, retargetTransferDrafts} = load("src/lib/participation-transfer.ts");
  const before = getSettlementPeriod(2027, "1"), after = getSettlementPeriod(2028, "2");
  const full = {...makeTransferDraft(p, before), targetSessions: "5"};
  const custom = {...full, memberId: "custom", targetSessions: "", entryMode: "midway", entryWeek: "2027-02-14", startsAt: "2027-02-15", endsAt: "2027-04-20"};
  const rows = [full, custom, {...full, memberId: "already-registered"}];
  const original = structuredClone(rows);
  const next = retargetTransferDrafts(rows, before, after, ["already-registered"]);
  assert.deepEqual(rows, original);
  assert.equal(next.length, 2);
  assert.equal(next[0].targetSessions, "5");
  assert.equal(next[0].startsAt, "2028-07-01"); assert.equal(next[0].endsAt, "2028-12-31");
  assert.deepEqual(next[1], {...custom, entryWeek:"", startsAt:"", endsAt:after.endsAt}, "midway dates must be chosen in the new semester");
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

test("schedule actions allow used-period edits atomically, reject overlap and detect stale editors", async () => {
  const f = fixture(), action = f.load("src/app/operation-periods/actions.ts").saveOperationPeriodAction;
  const make = overrides => {
    const form = new FormData();
    for (const [key, value] of Object.entries({year: "2029", half: "1", label: "2029년 상반기", starts_at: "2029-01-03", ends_at: "2029-07-18", proof_starts_at: "2029-07-19", proof_ends_at: "2029-07-25", ...overrides})) form.set(key, value);
    return form;
  };
  const result = await action({}, make({}));
  assert.equal(result.ok, true, result.message);
  const created = f.tables.operation_periods.at(-1);
  assert.equal(created.proof_starts_at, "2029-07-19"); assert.equal(created.proof_ends_at, "2029-07-25");
  const overlap = await action({}, make({half: "2", starts_at: "2029-07-18", ends_at: "2029-12-31"}));
  assert.equal(overlap.ok, false); assert.match(overlap.message, /겹칩니다/);
  const original = structuredClone(f.tables.operation_periods.find(p => p.year === 2026 && p.half === "2"));
  const edit = {...original, year: "2026", revision: "v1", label: "2026 하반기 운동 모임"};
  const changed = await action({}, make({...edit, starts_at: "2026-07-02"}));
  assert.equal(changed.ok, true, changed.message);
  assert.equal(f.tables.operation_periods.find(p => p.year === 2026 && p.half === "2").starts_at, "2026-07-02");
  assert.equal(f.calls.includes("member_participations"), false, "the DB transaction handles participant synchronization; no separate write/read race");
  assert.equal((await action({}, make(edit))).ok, true);
  assert.equal((await action({}, make({...edit, proof_ends_at: "2027-01-07"}))).ok, true);
  const legacy = f.tables.operation_periods.find(row => row.year === 2026 && row.half === "1");
  assert.equal((await action({}, make({...legacy, revision: "v1", label: "상반기 이름 수정"}))).ok, true);
  assert.equal(legacy.workout_proof_ends_at, "2026-06-27", "a label-only edit preserves the historical cutoff");
  assert.equal((await action({}, make({...legacy, revision: "v1", proof_ends_at: "2026-07-04"}))).ok, true);
  assert.equal(legacy.workout_proof_ends_at, "2026-06-27", "a certification-only edit also preserves the cutoff");
  assert.equal((await action({}, make({...edit, revision: "old"}))).ok, false);
  assert.ok(f.refreshed.includes("/operation-periods") && f.refreshed.includes("/penalty-documents") && f.refreshed.includes("/members/[id]/edit"));
});

test("schedule conflicts retain the whole draft contract and never refresh failed writes", async () => {
  for (const [message, expected] of [
    ["OP_PERIOD_PARTICIPATION_CONFLICT", /도중 참여일/],
    ["OP_PERIOD_PROOF_CONFLICT", /인증 날짜/],
    ["OP_PERIOD_WORKOUT_CONFLICT", /운동 기록/],
    ["OP_PERIOD_EXCEPTION_CONFLICT", /주간 제외/],
  ]) {
    const f = fixture();
    const original = f.tables.operation_periods.find(p => p.year === 2026 && p.half === "2");
    const before = structuredClone(f.tables);
    const form = new FormData();
    for (const [key, value] of Object.entries({...original, starts_at: "2026-07-02", revision: "v1"})) form.set(key, String(value));
    f.fail("operation_periods", "update", undefined, {code: "P0001", message});
    const result = await f.load("src/app/operation-periods/actions.ts").saveOperationPeriodAction({}, form);
    assert.equal(result.ok, false);
    assert.match(result.message, expected);
    assert.ok(result.submittedAt > 0);
    assert.deepEqual(f.tables, before);
    assert.deepEqual(f.refreshed, []);
  }
});
