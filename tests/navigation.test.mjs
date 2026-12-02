import { test } from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "./load-typescript.mjs";

test("week endpoint authenticates independently, validates Sunday and never caches private data", async () => {
  let authenticated = false, fail = false, calls = 0;
  const GET = createLoader({
    "@/lib/require-admin": {requireAdmin: async () => {if (!authenticated) throw new Error("login");}},
    "@/lib/data": {getWorkoutWeekData: async weekStart => {
      calls++;
      if (fail) throw new Error("private database detail");
      return {weekStart, slots: [], exceptions: []};
    }},
  })("src/app/api/workouts/week/route.ts").GET;
  const request = week => new Request(`http://localhost/api/workouts/week?week=${week}`);
  assert.equal((await GET(request("2026-12-27"))).status, 401);
  assert.equal(calls, 0);
  authenticated = true;
  for (const week of ["", "2026-02-30", "2026-12-28"]) assert.equal((await GET(request(week))).status, 400);
  assert.equal(calls, 0);
  const response = await GET(request("2026-12-27"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), {weekStart:"2026-12-27",slots:[],exceptions:[]});
  fail = true;
  const failure = await GET(request("2026-12-27"));
  assert.equal(failure.status, 503);
  assert.doesNotMatch(JSON.stringify(await failure.json()), /private database detail/);
});

test("record query starts before member query completes", async () => {
  let recordsStarted = false;
  const client = {from(table) {
    const q = {
      select() {return q;}, order() {return q;}, range() {return q;}, gte() {return q;}, lt() {return q;},
      then(resolve, reject) {
        if (table === "workout_sessions") recordsStarted = true;
        return Promise.resolve().then(() => {
          if (table === "members") assert.equal(recordsStarted, true);
          return {data: [], error: null};
        }).then(resolve, reject);
      },
    };
    return q;
  }};
  const data = createLoader({"@/lib/supabase-server": {createSupabaseAdmin: () => client}})("src/lib/data.ts");
  assert.deepEqual(await data.getWorkoutRecordsData("2026-11-29", ""), {members:[],workouts:[],selectedMemberId:""});
});
