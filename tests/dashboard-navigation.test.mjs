import { test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./load-typescript.mjs";

const {toSettlementPeriod} = createLoader()("src/lib/operation-period.ts");
const periods = [
  {year:2026, half:"1", label:"2026년 상반기", starts_at:"2026-02-01", ends_at:"2026-06-27"},
  {year:2026, half:"2", label:"2026년 하반기", starts_at:"2026-07-20", ends_at:"2026-12-12"},
].map(p => toSettlementPeriod({...p, proof_starts_at:p.ends_at, proof_ends_at:p.ends_at, workout_proof_ends_at:p.ends_at, final_deadline:p.ends_at, updated_at:"fixture"}));
const empty = {displayRows:[], memberProgress:[], dailyActivity:[], recent:[], goalStreak:{weeks:3,memberCount:0,members:[]}, pendingParticipationCount:0, pendingGoalCount:0, completionRate:null, totals:{members:0, excusedMembers:0, recordedWorkouts:0, recordedMinutes:0, recordedMembers:0, workouts:0}};

function pageFixture(available = periods, today = "2026-12-03") {
  const calls = [];
  const calendar = createLoader()("src/lib/calendar.ts");
  const page = createLoader({
    "@/lib/supabase-server":{isSupabaseReady:()=>true},
    "@/lib/operation-periods-server":{listOperationPeriods:async()=>available},
    "@/lib/calendar":{...calendar, todayYmd:()=>today},
    "@/lib/data":{getCurrentWeekStart:()=>calendar.weekStartForDate(today), getDashboardData:async(week,period)=>{calls.push({week,half:period.half});return empty;}},
  })("src/app/page.tsx").default;
  return {calls, page:params=>page({searchParams:Promise.resolve(params)})};
}

test("dashboard semester and week selection drives the query and keeps sort/status on every week link", async()=>{
  const f=pageFixture();
  for(const [params,half,week] of [
    [{},"2","2026-11-29"],
    [{year:"2026",half:"1"},"1","2026-06-21"],
    [{year:"2026",half:"2",week:"2026-07-19"},"2","2026-07-19"],
    [{week:"2026-02-01"},"1","2026-02-01"],
    [{year:"2026",half:"2",week:"2026-02-01"},"2","2026-11-29"],
    [{year:"2026",half:"2",week:"2026-12-06"},"2","2026-11-29"],
  ]) {
    const view=await f.page({...params,sort:"name_desc",status:"in_progress"});
    assert.deepEqual(f.calls.at(-1),{week,half});
    const nav=view.props.children[0];
    assert.equal(nav.props.period.half,half);
    assert.equal(nav.props.selectedWeek.weekStart,week);
    const html=renderToStaticMarkup(view);
    assert.doesNotMatch(html,/weekly-picker|dashboard-week|>조회<|weekly-sort/);
    const tabs=html.match(/<nav class="weekly-week-tabs"[\s\S]*?<\/nav>/)[0];
    assert.equal((tabs.match(/aria-current="page"/g)??[]).length,1);
    const hrefs=[...tabs.matchAll(/href="([^"]+)"/g)].map(m=>m[1]);
    assert.ok(hrefs.length>0);
    for(const href of hrefs)assert.match(href,new RegExp(`year=2026&amp;half=${half}&amp;sort=name_desc&amp;status=in_progress&amp;week=`));
    assert.match(html,new RegExp(`/weekly-exceptions\\?year=2026&amp;half=${half}&amp;week=${week}`));
  }
});

test("dashboard navigation shows the whole semester, future weeks disabled, and a current-week badge without a jump button",async()=>{
  const view=await pageFixture().page({year:"2026",half:"1"});
  const nav=view.props.children[0];
  const html=renderToStaticMarkup(nav);
  assert.doesNotMatch(html,/>이번 주<\/a>|>이번 주<\/button>|data-slot="badge"[^>]*>이번 주/);
  const currentView=await pageFixture().page({year:"2026",half:"2"});
  const current=renderToStaticMarkup(currentView.props.children[0]);
  assert.match(current,/<span data-slot="badge"[^>]*>이번 주<\/span>/);
  assert.doesNotMatch(current,/>이번 주<\/a>|>이번 주<\/button>/);
  const olderView=await pageFixture().page({year:"2026",half:"2",week:"2026-11-22"});
  assert.match(renderToStaticMarkup(olderView.props.children[0]),/<span data-slot="badge"[^>]*>이번 주<\/span>/);
  assert.match(current,/<button[^>]*disabled[^>]*aria-label="21주차 \(12\/6 ~ 12\/12\)"/);
  assert.match(current,/1주차 \(7\/20 ~ 7\/25\)/);
  const monday=pageFixture(periods,"2026-07-20");
  await monday.page({});
  assert.deepEqual(monday.calls,[{week:"2026-07-19",half:"2"}]);
  const noPeriod=pageFixture([]);
  await noPeriod.page({});assert.deepEqual(noPeriod.calls,[]);
  await assert.rejects(pageFixture().page({year:"2027",half:"1"}),/등록된 운영 기간/);
});
