import { test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./load-typescript.mjs";

const load = createLoader();
const { toSettlementPeriod } = load("src/lib/operation-period.ts");
const { selectOperationWeek } = load("src/lib/operation-week.ts");
const periods = [
  { year: 2026, half: "1", label: "2026년 상반기", starts_at: "2026-02-01", ends_at: "2026-06-28" },
  { year: 2026, half: "2", label: "2026년 하반기", starts_at: "2026-07-20", ends_at: "2026-12-12" },
].map(row => toSettlementPeriod({ ...row, proof_starts_at: row.ends_at.slice(0, 8) + "01",
  proof_ends_at: row.ends_at, workout_proof_ends_at: row.ends_at, final_deadline: row.ends_at, updated_at: "v1" }));
const select = (params = {}, today = "2026-12-03") => selectOperationWeek(periods, params, today);

test("exception weeks cover the entire registered semester and clamp boundary labels", () => {
  const second = select({ year: "2026", half: "2" });
  assert.equal(second.weeks.length, 21);
  assert.equal(second.weeks[0].weekStart, "2026-07-19");
  assert.equal(second.weeks[0].label, "1주차 (7/20 ~ 7/25)");
  assert.equal(second.weeks.at(-1).weekStart, "2026-12-06");
  assert.equal(second.weeks.at(-1).label, "21주차 (12/6 ~ 12/12)");
  assert.equal(second.selectedWeek.weekStart, "2026-11-29");
  const first = select({ year: "2026", half: "1" });
  assert.equal(first.weeks.length, 22);
  assert.equal(first.weeks.at(-1).label, "22주차 (6/28 ~ 6/28)");
});

test("week selection follows the period for current, past, future and invalid week URLs", () => {
  assert.equal(select().period.half, "2");
  assert.equal(select({ year: "2026", half: "1" }).selectedWeek.weekStart, "2026-06-28");
  assert.equal(select({ year: "2026", half: "2" }, "2026-06-01").selectedWeek.weekStart, "2026-07-19");
  for (const week of ["2026-02-01", "2026-11-30", "2026-02-30", "bad"]) {
    assert.equal(select({ year: "2026", half: "2", week }).selectedWeek.weekStart, "2026-11-29");
  }
  const requested = select({ year: ["2026"], half: ["2"], week: ["2026-12-06", "2026-11-29"] });
  assert.equal(requested.selectedWeek.weekStart, "2026-12-06");
  assert.throws(() => select({ year: "2027", half: "1" }), /등록된 운영 기간/);
  assert.equal(selectOperationWeek([], {}, "2026-12-03"), null);
});

test("legacy week-only links retain the appropriate semester including its partial first week", () => {
  const first = select({ week: "2026-02-01" });
  assert.equal(first.period.half, "1");
  assert.equal(first.selectedWeek.weekStart, "2026-02-01");
  const boundary = select({ week: "2026-07-19" }, "2026-03-01");
  assert.equal(boundary.period.half, "2");
  assert.equal(boundary.selectedWeek.weekStart, "2026-07-19");
  assert.equal(select({ week: "2026-02-02" }).period.half, "2");
});

test("page tabs, query and registration share one selected week and navigation retains the semester", async () => {
  const queried = [];
  const pageLoad = createLoader({
    "@/lib/supabase-server": { isSupabaseReady: () => true },
    "@/lib/operation-periods-server": { listOperationPeriods: async () => periods },
    "@/lib/data": { listMembers: async () => [], listParticipations: async () => [], listWeeklyExceptions: async week => { queried.push(week); return []; } },
    "@/app/weekly-exceptions/actions": { upsertWeeklyExceptionAction: async () => ({}), deleteWeeklyExceptionAction: async () => ({}) },
  });
  const Page = pageLoad("src/app/weekly-exceptions/page.tsx").default;
  for (const [half, week, count] of [["2", "2026-07-19", 21], ["2", "2026-12-06", 21], ["1", "2026-02-01", 22]]) {
    const view = await Page({ searchParams: Promise.resolve({ year: "2026", half, week }) });
    const html = renderToStaticMarkup(view);
    const nav = html.match(/<nav\b[^>]*>[\s\S]*?<\/nav>/)[0];
    assert.equal((nav.match(/<a /g) ?? []).length, count);
    assert.equal((nav.match(/aria-current="page"/g) ?? []).length, 1);
    const activeTab = nav.match(/<a\b[^>]*aria-current="page"[^>]*>/)[0];
    assert.match(activeTab, new RegExp(`href="/weekly-exceptions\\?year=2026&amp;half=${half}&amp;week=${week}"`));
    assert.equal((nav.match(new RegExp(`href="/weekly-exceptions\\?year=2026&amp;half=${half}&amp;week=`, "g")) ?? []).length, count);
    assert.match(html, new RegExp(`name="week_start" value="${week}"`));
    assert.match(html, /name="year" value="2026"/);
    assert.match(html, new RegExp(`name="half" value="${half}"`));
    assert.doesNotMatch(html, /주차 변경|기준 주차|name="week"|최근 주차 바로가기/);
    assert.equal(queried.at(-1), week);
    const manager = view.props.children.at(-1);
    assert.equal(manager.key, `2026-${half}-${week}`);
    assert.match(html, new RegExp(`${manager.props.weekLabel.replace(/[()]/g, "\\$&")} 제외 대상 등록`));
  }
});

test("record page retains semester and applied member on tabs and search, while reset keeps the selected week", async () => {
  const memberId = "00000000-0000-4000-8000-000000000001";
  const calls = [];
  const pageLoad = createLoader({
    "next/navigation": {useRouter: () => ({refresh() {}})},
    "@/lib/supabase-server": {isSupabaseReady: () => true},
    "@/lib/operation-periods-server": {listOperationPeriods: async () => periods},
    "@/lib/data": {getWorkoutRecordsData: async (period, week, requested) => {
      calls.push({half:period.half, week, requested});
      return {members:[{id:memberId,name:"예시 회원"}], workouts:[], selectedMemberId:requested === memberId ? memberId : ""};
    }},
  });
  const Page = pageLoad("src/app/workout-records/page.tsx").default;
  const view = await Page({searchParams:Promise.resolve({year:"2026",half:"2",week:"2026-07-19",member:memberId})});
  assert.deepEqual(calls, [{half:"2",week:"2026-07-19",requested:memberId}]);
  const html = renderToStaticMarkup(view);
  const nav = html.match(/<nav\b[^>]*>[\s\S]*?<\/nav>/)[0];
  assert.equal((nav.match(/<a /g) ?? []).length, 21);
  assert.equal((nav.match(new RegExp(`&amp;member=${memberId}`, "g")) ?? []).length, 21);
  assert.match(html, /name="year" value="2026"/);
  assert.match(html, /name="half" value="2"/);
  assert.match(html, /name="week" value="2026-07-19"/);
  assert.match(html, /href="\/workout-records\?year=2026&amp;half=2&amp;week=2026-07-19"/);
  assert.doesNotMatch(html, /최근 주차 바로가기|name="week"[^>]*role="combobox"/);
  assert.match(html, /1주차 \(7\/20 ~ 7\/25\) 인증 기록/);
  const filter = view.props.children[1];
  const picker = filter.type(filter.props).props.children.props.children[0].props.children[0];
  assert.equal(picker.props.hrefForPeriod(periods[0]), "/workout-records?year=2026&half=1");
  assert.equal(view.props.children.at(-1).props.children.at(-1).key, `2026-2-2026-07-19-${memberId}`);
  await Page({searchParams:Promise.resolve({week:"2026-02-01"})});
  assert.deepEqual(calls.at(-1), {half:"1",week:"2026-02-01",requested:""});
});
