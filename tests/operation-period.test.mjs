import { test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./load-typescript.mjs";

const load = createLoader({"next/navigation": {useRouter: () => ({replace() {}, refresh() {}})}});
const {parseOperationPeriod, toSettlementPeriod, selectOperationPeriod, periodForDate} = load("src/lib/operation-period.ts");
function form(changes = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries({year: "2027", half: "1", label: "2027년 상반기", starts_at: "2027-01-03", ends_at: "2027-07-18", ...changes})) form.set(key, value);
  return form;
}
const period = toSettlementPeriod({...parseOperationPeriod(form()), updated_at: "v1"});

test("registered periods are selected by actual dates, with upcoming and historical defaults", () => {
  const next = toSettlementPeriod({...parseOperationPeriod(form({half: "2", label: "2027년 하반기", starts_at: "2027-07-25", ends_at: "2028-01-08"})), updated_at: "v1"});
  assert.equal(selectOperationPeriod([period, next], {}, "2027-07-12"), period);
  assert.equal(selectOperationPeriod([period, next], {}, "2027-07-20"), next);
  assert.equal(selectOperationPeriod([period, next], {}, "2028-02-01"), next);
  assert.equal(periodForDate([period, next], "2027-07-18"), period);
  assert.equal(periodForDate([period, next], "2027-07-19"), undefined);
  assert.equal(selectOperationPeriod([], {}, "2027-07-12"), null);
  assert.throws(() => selectOperationPeriod([period], {year: "2027", half: "2"}), /등록된/);
  assert.equal(selectOperationPeriod([period, next], {year: "2027", half: "1"}, "2028-02-01"), period);
});

test("schedule validation accepts arbitrary dates but rejects malformed, reversed and invalid proof ranges", () => {
  assert.equal(period.endsAt, "2027-07-18"); assert.equal(period.proofStartsAt, "2027-07-01");
  for (const changes of [{year: "2027.5"}, {half: "3"}, {label: " "}, {starts_at: "2027-02-30"}, {starts_at: "2027-07-19"}, {proof_starts_at: "2027-01-02"}, {proof_ends_at: "2027-07-19"}, {proof_starts_at: "2027-07-17", proof_ends_at: "2027-07-16"}, {workout_proof_ends_at: "2027-07-19"}, {final_deadline: "2027-07-17"}]) {
    assert.throws(() => parseOperationPeriod(form(changes)), JSON.stringify(changes));
  }
  assert.equal(parseOperationPeriod(form({starts_at: "2027-07-10"})).proof_starts_at, "2027-07-10");
});

test("registration and shared selection display the configured schedule and use its actual end", () => {
  const {OperationPeriodPicker} = load("src/components/operation-period-picker.tsx");
  const picker = renderToStaticMarkup(React.createElement(OperationPeriodPicker, {periods: [period], value: period, onChange() {}}));
  assert.match(picker, /2027년 상반기/); assert.match(picker, /2027-01-03/); assert.match(picker, /2027-07-18/);
  const {MemberDetailForm} = load("src/components/member-detail-form.tsx");
  const html = renderToStaticMarkup(React.createElement(MemberDetailForm, {periods: [period], settlementPeriod: period, today: "2027-07-12", action: async () => ({}), submitLabel: "회원 등록"}));
  assert.match(html, /name="starts_at"[^>]*value="2027-07-12"/);
  assert.match(html, /name="ends_at" value="2027-07-18"/);
  assert.match(html, /name="period_revision" value="v1"/);
  assert.doesNotMatch(html, /2027-06-30/);
  const guidance = load("src/lib/workout-participation-guidance.ts").workoutParticipationGuidance([], "fake", "2027-07-12", [period]);
  assert.equal(guidance.href, "/members/fake/edit?year=2027&half=1#participation");
});
