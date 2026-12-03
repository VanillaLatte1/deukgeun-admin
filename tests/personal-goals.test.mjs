import { test } from "node:test";
import assert from "node:assert/strict";
import { createLoader } from "./load-typescript.mjs";
const load = createLoader();
const { parsePersonalGoals, formatPersonalGoal, formatPersonalGoals } = load("src/lib/personal-goals.ts");
const { parseParticipationInput } = load("src/lib/participation-input.ts");
const id = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const measurement = { id, type: "measurement", metric: "weight", baseline: 57, target: 56 };
const practice = { id: other, type: "practice", weekly_sessions: 1, minutes_per_session: 40 };

test("legacy final goal text stays separate without inventing a baseline, target or unit", () => {
  const original = {title:"체지방량 감량", value:"1", note:null};
  assert.deepEqual(formatPersonalGoals([practice], original), ["체지방량 감량 · 1", "매주 1회 · 1회 40분 운동"]);
  assert.deepEqual(formatPersonalGoals([], {...original, title:null, value:" 1 ", note:"원문 메모"}), [" 1  · 원문 메모"]);
  assert.deepEqual(formatPersonalGoals([measurement]), [formatPersonalGoal(measurement)]);
  const form = new FormData();
  for (const [key,value] of Object.entries({year:"2026",half:"1",entry_mode:"semester",personal_goals:JSON.stringify([practice]),legacy_final_goal:JSON.stringify(original)})) form.set(key,value);
  const parsed = parseParticipationInput(form);
  assert.deepEqual(parsed.personal_goals, [practice]);
  assert.equal(Object.hasOwn(parsed, "legacy_final_goal"), false);
});

test("multiple measurements and practice goals preserve precision and remain independent of final judgement", () => {
  const goals = [measurement, { ...measurement, id: other, metric: "skeletal_muscle", baseline: 25.71, target: 26.71 }];
  assert.deepEqual(parsePersonalGoals(JSON.stringify(goals)), goals);
  assert.equal(formatPersonalGoal(goals[1]), "골격근량 25.71 → 26.71kg");
  assert.equal(formatPersonalGoal(practice), "매주 1회 · 1회 40분 운동");
  assert.deepEqual(parsePersonalGoals(JSON.stringify([measurement, practice])), [measurement, practice]);
  const form = new FormData();
  for (const [key, value] of Object.entries({year: "2026", half: "2", entry_mode: "semester", personal_goals: JSON.stringify([practice])})) form.set(key, value);
  const parsed = parseParticipationInput(form);
  assert.deepEqual(parsed.personal_goals, [practice]);
  assert.equal(parsed.overall_goal_achieved, null);
  assert.equal(parsed.target_sessions, null);
  assert.equal(parsed.starts_at, "2026-07-01");
  assert.equal(parsed.status, "confirmed");
});

test("invalid personal goals are rejected server-side, including empty, non-finite, duplicate and out-of-range values", () => {
  for (const raw of ["", "{}", "null", "[null]", "[[]]", "broken", JSON.stringify(Array(21).fill(measurement)), JSON.stringify([measurement, measurement])]) assert.throws(() => parsePersonalGoals(raw));
  for (const patch of [{id:""}, {type:"other"}, {metric:"__proto__"}, {baseline:""}, {baseline:null}, {baseline:true}, {baseline:[]}, {target:"Infinity"}, {target:-1}, {target:1001}, {target:1.001}, {metric:"body_fat_percentage",target:101}]) assert.throws(() => parsePersonalGoals(JSON.stringify([{...measurement,...patch}])));
  for (const patch of [{weekly_sessions:0}, {weekly_sessions:6}, {weekly_sessions:1.5}, {minutes_per_session:0}, {minutes_per_session:1441}, {minutes_per_session:""}]) assert.throws(() => parsePersonalGoals(JSON.stringify([{...practice,...patch}])));
});

test("omitted goals preserve old-client payload semantics while explicit empty list clears goals", () => {
  const form = new FormData();
  for (const [key, value] of Object.entries({year:"2026",half:"2",entry_mode:"semester"})) form.set(key,value);
  assert.equal(Object.hasOwn(parseParticipationInput(form), "personal_goals"), false);
  form.set("personal_goals", "[]");
  assert.deepEqual(parseParticipationInput(form).personal_goals, []);
});
