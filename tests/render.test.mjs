import { test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./load-typescript.mjs";

const load = createLoader({
  "next/navigation": { useRouter: () => ({ push() {}, refresh() {} }) },
  "@/lib/supabase-server": { createSupabaseAdmin: () => { throw new Error("Render tests must not access DB"); } },
});
const legacyPeriod = load("src/lib/settlement-period.ts").getSettlementPeriod;
const period = legacyPeriod(2027, "1");
const registeredPeriods = [2026, 2027, 2028, 2040].flatMap(year => ["1", "2"].map(half => legacyPeriod(year, half)));

test("shared actions preserve button submission, disabled state and native navigation links", () => {
  const { Button, ButtonLink } = load("src/components/ui/button.tsx");
  const action = renderToStaticMarkup(React.createElement(Button, { type: "submit", disabled: true, name: "operation", value: "save" }, "저장 중"));
  assert.match(action, /<button /);
  assert.match(action, /type="submit"/);
  assert.match(action, /disabled=""/);
  assert.match(action, /name="operation"/);
  const navigation = renderToStaticMarkup(React.createElement(ButtonLink, { href: "/members?year=2027&half=1", target: "_blank", rel: "noreferrer" }, "회원 목록"));
  assert.match(navigation, /<a /);
  assert.match(navigation, /href="\/members\?year=2027&amp;half=1"/);
  assert.match(navigation, /target="_blank"/);
  assert.doesNotMatch(navigation, /role="button"|<button/);
});

test("participation form renders semester-specific nullable targets and settlement", () => {
  const { MemberDetailForm } = load("src/components/member-detail-form.tsx");
  const html = renderToStaticMarkup(React.createElement(MemberDetailForm, {
    action: async () => ({ ok: true, message: "", submittedAt: 1 }), submitLabel: "반기 참여 등록", settlementPeriod: period, periods: registeredPeriods,
    member: { id: "fake", name: "가상 회원", gender: "M" },
  }));
  assert.match(html, /2027년 상반기/);
  assert.match(html, /name="year" value="2027"/);
  assert.match(html, /name="target_sessions" value=""/);
  assert.match(html, /name="overall_goal_achieved" value="pending"/);
  assert.match(html, /name="penalty_amount"[^>]*value=""/);
  assert.match(html, /name="ends_at"/);
  assert.match(html, /aria-label="첫 주 면제 안내"/);
  assert.match(html, /for="member-participation-start"/);
  assert.doesNotMatch(html, /member-first-week-policy|주중 신규 참여 시 첫 주 면제/);
  assert.doesNotMatch(html, /첫 주·마지막 주의 목표 계산|기준 미정\(판정 보류\)|주간 목표 그대로 적용/);
  assert.match(html, /name="goal_proof_achieved"/);
  assert.match(html, /name="goal_proof_date"/);
});

test("new member form includes profile, goals and participation in one submit", () => {
  const { MemberDetailForm } = load("src/components/member-detail-form.tsx");
  const html = renderToStaticMarkup(React.createElement(MemberDetailForm, {
    action: async () => ({}), submitLabel: "회원 등록", registrationId: "new-member", settlementPeriod: period, periods: registeredPeriods,
  }));
  for (const name of ["name", "gender", "member_id", "target_sessions", "target_minutes", "starts_at", "ends_at", "penalty_amount"]) assert.match(html, new RegExp(`name="${name}"`));
  assert.equal((html.match(/<form /g) ?? []).length, 1);
  assert.doesNotMatch(html, /공통 회원|기존 회원/);
  assert.doesNotMatch(html, /name="(?:overall_goal_achieved|goal_proof_achieved|goal_proof_date|goal_proof_note)"/);
  assert.doesNotMatch(html, /최종 목표·정산|운동 증적|증적 날짜|증적 메모/);
  assert.match(html, /벌금액 설정/);
  assert.match(html, /type="hidden" name="ends_at" value="2027-06-30"/);
  assert.match(html, /name="end_mode" value="semester"/);
  assert.doesNotMatch(html, /참여 종료일|중도 종료 설정/);
  assert.match(html, /aria-label="첫 주 면제 안내"/);
  assert.doesNotMatch(html, /member-first-week-policy|주중 신규 참여 시 첫 주 면제/);
  assert.doesNotMatch(html, /주간 목표 그대로 적용|기준 미정\(판정 보류\)/);
});

test("start-date helper matches exemption eligibility without showing a policy block or misleading existing members", () => {
  const { MemberDetailForm } = load("src/components/member-detail-form.tsx");
  const settlementPeriod = load("src/lib/settlement-period.ts").getSettlementPeriod(2026, "2");
  const participation = {id: "current", member_id: "fake", year: 2026, half: "2", status: "confirmed", starts_at: "2026-12-03", ends_at: "2026-12-31"};
  const props = {action: async () => ({}), submitLabel: "저장", settlementPeriod, periods: registeredPeriods, member: {id: "fake", name: "가상 회원"}, participation};
  const render = changes => renderToStaticMarkup(React.createElement(MemberDetailForm, {...props, ...changes}));
  // The currently edited row is replaced by the draft, rather than treated as prior membership.
  const html = render({participationHistory: [{...participation, starts_at: "2026-11-19"}]});
  assert.match(html, /첫 주 면제 · 12월 6일\(일\)부터 목표 적용/);
  assert.match(html, /aria-describedby="member-first-week-hint"/);
  assert.doesNotMatch(html, /member-first-week-policy/);
  const earlier = {...participation, half: "1", starts_at: "2026-02-01", ends_at: "2026-06-30"};
  assert.doesNotMatch(render({participationHistory: [earlier]}), /12월 6일|부터 목표 적용/);
  assert.doesNotMatch(render({}), /12월 6일|부터 목표 적용/, "unknown history must not imply a new member");
  for (const starts_at of ["", "2026-12-06", "2026-02-30", "2027-01-07"]) {
    assert.doesNotMatch(render({participation: {...participation, starts_at}, participationHistory: []}), /부터 목표 적용/);
  }
  assert.match(render({participation: {...participation, status: "pending"}, participationHistory: []}), /참여 확정 시 첫 주 면제/);
  assert.match(render({participation: {...participation, ends_at: "2026-12-04"}, participationHistory: []}), /참여 종료일까지 목표 판정 제외/);
});

test("member list preserves the return filter without fixing the registration semester", () => {
  const { MembersManager } = load("src/components/members-manager.tsx");
  const html = renderToStaticMarkup(React.createElement(MembersManager, {
    settlementPeriodLabel: period.label, periodQuery: "year=2027&half=1", members: [{ id: "fake", name: "가상 회원", genderLabel: "남성", finalGoalStatusLabel: "미확정", settlementLabel: "계산 보류", targetSessionsLabel: "미확정", targetMinutesLabel: "미확정", createdAtLabel: "미확정 ~ 미확정", participationStatus: "참여 미확정", hasParticipation: true }],
  }));
  assert.match(html, /신규 회원 등록/); assert.match(html, /이전 명단에서 추가/);
  assert.match(html, /\/members\/new\?returnYear=2027&amp;returnHalf=1/);
  assert.match(html, /\/members\/new\?mode=participation&amp;returnYear=2027&amp;returnHalf=1/);
  assert.doesNotMatch(html, /\/members\/new\?(?:mode=participation&amp;)?year=/);
  assert.match(html, /\/penalty-documents\?member=fake&amp;year=2027&amp;half=1/);
});

test("both registration routes expose their own period picker and keep the list return period separate", async () => {
  const pageLoad = createLoader({
    "@/lib/operation-periods-server": {listOperationPeriods: async () => registeredPeriods},
    "next/navigation": {useRouter: () => ({replace() {}, refresh() {}})},
    "@/lib/supabase-server": {isSupabaseReady: () => true},
    "@/lib/data": {listMembers: async () => [], listParticipations: async () => []},
    "@/app/members/actions": {createMemberAction: async () => ({}), addExistingMembersAction: async () => ({})},
  });
  const current = pageLoad("src/lib/settlement-period.ts").getActiveSettlementPeriod();
  for (const mode of [undefined, "participation"]) {
    const page = await pageLoad("src/app/members/new/page.tsx").default({searchParams: Promise.resolve({mode, returnYear: "2040", returnHalf: "1"})});
    const html = renderToStaticMarkup(page);
    assert.match(html, /aria-label="등록할 기간"/);
    assert.match(html, /href="\/members\?year=2040&amp;half=1"/);
    assert.match(html, new RegExp(`name="year" value="${current.year}"`));
    assert.match(html, new RegExp(`name="half" value="${current.half}"`));
    if (mode) assert.match(html, /aria-label="불러올 기간"/);
  }
});

test("new registration keeps drafts and identity across periods without reusing another period's participation ID", async () => {
  const slots = [];
  let cursor = 0, tree, actionState, submitted;
  const stateHook = initial => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = typeof initial === "function" ? initial() : initial;
    return [slots[index], value => { slots[index] = typeof value === "function" ? value(slots[index]) : value; }];
  };
  const localLoad = createLoader({
    react: {...React, useState: stateHook, useRef: value => stateHook(() => ({current: value}))[0], useEffect() {},
      useActionState: (action, initial) => {
        actionState ??= initial;
        return [actionState, async form => { actionState = await action(actionState, form); }, false];
      }},
    "next/navigation": {useRouter: () => ({replace() {}})},
    "@/components/member-form-guard": {useMemberFormGuard: () => () => {}},
    "@/components/operation-period-picker": {OperationPeriodPicker: "period-picker"},
    "@/components/form-select-field": {FormSelectField: "form-select"},
    "@/components/member-goal-settlement-fields": {MemberGoalSettlementFields: "settlement-fields"},
    "@/components/ui/button": {Button: "button"},
    "@/components/ui/toast": {showSuccessToast() {}},
  });
  const Form = localLoad("src/components/member-detail-form.tsx").MemberDetailForm;
  const props = {settlementPeriod: period, periods: registeredPeriods, today: "2027-01-03", registrationId: "same-member", submitLabel: "회원 등록", action: async (_, form) => {
    submitted = form;
    return {ok: false, message: "가상 저장 오류", submittedAt: 1, memberId: "same-member",
      participationId: form.get("year") === "2027" ? "participation-2027" : undefined};
  }};
  const find = predicate => {
    const visit = node => {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) return node.map(visit).find(Boolean);
      return predicate(node) ? node : visit(node.props?.children);
    };
    return visit(tree);
  };
  const render = () => { cursor = 0; tree = Form(props); };
  const submit = async () => {
    const form = new FormData();
    for (const name of ["member_id", "year", "half", "name", "target_minutes", "participation_id", "starts_at", "ends_at", "end_mode"]) {
      const node = find(node => node.props?.name === name);
      if (node) form.set(name, String(node.props.value));
    }
    await find(node => node.type === "form").props.action(form);
    render();
  };
  render();
  const hint = () => find(node => node.props?.id === "member-first-week-hint").props.children;
  assert.equal(hint(), "");
  assert.equal(find(node => node.props?.name === "starts_at").props.value, "2027-01-03");
  find(node => node.props?.label === "등록할 기간").props.onChange({year: 2028, half: "2"});
  render();
  assert.equal(find(node => node.props?.name === "starts_at").props.value, "2028-07-01");
  assert.equal(find(node => node.props?.name === "ends_at").props.value, "2028-12-31");
  find(node => node.props?.label === "등록할 기간").props.onChange({year: 2027, half: "1"});
  render();
  assert.equal(find(node => node.props?.name === "starts_at").props.value, "2027-01-03");
  find(node => node.props?.name === "starts_at").props.onChange({target: {value: "2027-01-07"}});
  render();
  assert.equal(hint(), "참여 확정 시 첫 주 면제 · 1월 10일(일)부터 목표 적용");
  find(node => node.props?.name === "status").props.onValueChange("confirmed");
  render();
  assert.equal(hint(), "첫 주 면제 · 1월 10일(일)부터 목표 적용");
  find(node => node.props?.name === "starts_at").props.onChange({target: {value: "2027-01-10"}});
  render();
  assert.equal(hint(), "");
  find(node => node.props?.name === "starts_at").props.onChange({target: {value: ""}});
  render();
  find(node => node.props?.name === "name").props.onChange({target: {value: "가상 회원"}});
  find(node => node.props?.name === "target_minutes").props.onChange({target: {value: "75"}});
  render(); await submit();
  assert.equal(find(node => node.props?.name === "participation_id").props.value, "participation-2027");
  find(node => node.props?.label === "등록할 기간").props.onChange({year: 2028, half: "2"});
  render();
  assert.equal(find(node => node.props?.name === "name").props.value, "가상 회원");
  assert.equal(find(node => node.props?.name === "target_minutes").props.value, "75");
  assert.equal(find(node => node.props?.name === "participation_id"), undefined);
  assert.equal(find(node => node.props?.role === "alert"), undefined);
  await submit();
  assert.equal(submitted.get("member_id"), "same-member");
  assert.equal(submitted.get("year"), "2028"); assert.equal(submitted.get("half"), "2");
  assert.equal(submitted.get("starts_at"), "", "a manually cleared start must not be filled again");
  assert.equal(submitted.get("ends_at"), "2028-12-31"); assert.equal(submitted.get("end_mode"), "semester");
  assert.equal(submitted.has("participation_id"), false);
  assert.equal(find(node => node.props?.name === "participation_id"), undefined);
});

test("new-member start defaults to today only within the selected semester", () => {
  const { defaultMemberStart } = load("src/lib/member-form-state.ts");
  assert.equal(defaultMemberStart(period, "2027-04-02"), "2027-04-02");
  assert.equal(defaultMemberStart(period, "2027-01-01"), "2027-01-01");
  assert.equal(defaultMemberStart(period, "2027-06-30"), "2027-06-30");
  assert.equal(defaultMemberStart(period, "2026-12-31"), "2027-01-01");
  assert.equal(defaultMemberStart(period, "2027-07-01"), "2027-01-01");
});

test("editing retains an early end and only changes it through explicit end settings and save", async () => {
  const slots = [];
  let cursor = 0, tree, actionState, submitted;
  const stateHook = initial => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = typeof initial === "function" ? initial() : initial;
    return [slots[index], value => { slots[index] = typeof value === "function" ? value(slots[index]) : value; }];
  };
  const localLoad = createLoader({
    react: {...React, useState: stateHook, useRef: value => stateHook(() => ({current: value}))[0], useEffect() {},
      useActionState: (action, initial) => {
        actionState ??= initial;
        return [actionState, async form => { actionState = await action(actionState, form); }, false];
      }},
    "next/navigation": {useRouter: () => ({replace() {}})},
    "@/components/member-form-guard": {useMemberFormGuard: () => () => {}},
    "@/components/form-select-field": {FormSelectField: "form-select"},
    "@/components/member-goal-settlement-fields": {MemberGoalSettlementFields: "settlement-fields"},
    "@/components/ui/button": {Button: "button"},
    "@/components/ui/toast": {showSuccessToast() {}},
  });
  const Form = localLoad("src/components/member-detail-form.tsx").MemberDetailForm;
  const participation = {id: "participation", member_id: "fake", year: 2027, half: "1", status: "confirmed", starts_at: "2027-01-01", ends_at: "2027-04-20"};
  const props = {settlementPeriod: period, periods: registeredPeriods, today: "2027-04-02", member: {id: "fake", name: "가상 회원"}, participation, submitLabel: "저장", action: async (_, form) => {
    submitted = form;
    return {ok: false, message: "가상 저장 오류", submittedAt: 1};
  }};
  const find = predicate => {
    const visit = node => {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) return node.map(visit).find(Boolean);
      return predicate(node) ? node : visit(node.props?.children);
    };
    return visit(tree);
  };
  const render = () => { cursor = 0; tree = Form(props); };
  const field = name => find(node => node.props?.name === name).props;
  const toggle = label => { find(node => node.type === "button" && node.props.children === label).props.onClick(); render(); };
  render();
  assert.equal(field("ends_at").type, "date"); assert.equal(field("ends_at").value, "2027-04-20");
  assert.equal(field("end_mode").value, "custom");
  toggle("운영 종료일까지 참여");
  assert.equal(field("ends_at").type, "hidden"); assert.equal(field("ends_at").value, "2027-06-30");
  assert.equal(field("end_mode").value, "semester");
  toggle("중도 종료 설정");
  assert.equal(field("ends_at").type, "date"); assert.equal(field("ends_at").value, "2027-04-02");
  field("ends_at").onChange({target: {value: "2027-04-15"}}); render();
  assert.equal(submitted, undefined, "changing end settings does not save automatically");
  const form = new FormData();
  for (const name of ["year", "half", "starts_at", "ends_at", "end_mode"]) form.set(name, String(field(name).value));
  await find(node => node.type === "form").props.action(form); render();
  assert.equal(submitted.get("ends_at"), "2027-04-15");
  assert.equal(field("ends_at").value, "2027-04-15", "failed saves preserve the edited early end");
  assert.equal(participation.ends_at, "2027-04-20", "the saved participation is not mutated by draft edits");
});

test("pending penalty document never renders an unknown total as zero or a final bill", async () => {
  const participation = {
    id: "p", member_id: "fake", year: 2027, half: "1", status: "pending", starts_at: null, ends_at: null,
    target_sessions: null, target_minutes: null, overall_goal_achieved: null, penalty_amount: null,
    goal_proof_achieved: null, goal_proof_date: null, goal_proof_note: null, partial_week_policy: "pending", evidence_note: null,
  };
  const summary = load("src/lib/participation.ts").calculateParticipation(participation, [], [], "2027-01-01", "2027-01-02");
  const pageLoader = createLoader({
    "@/lib/operation-periods-server": {listOperationPeriods: async () => registeredPeriods},
    "next/navigation": { useRouter: () => ({ push() {}, refresh() {} }) },
    "@/lib/data": { WEEKLY_SHORTFALL_FINE_AMOUNT: 10000, getPenaltyDocumentData: async () => ({
      range: { label: period.label, settlementPeriod: period, periods: registeredPeriods, from: "2027-01-01", to: "2027-01-02", selectedWeekStart: "2026-12-27" },
      weekStarts: ["2026-12-27"], summaries: [{ ...summary, participation, member: { id: "fake", name: "가상 회원" } }],
    }) },
  });
  const page = await pageLoader("src/app/penalty-documents/page.tsx").default({ searchParams: Promise.resolve({ year: "2027", half: "1" }) });
  const html = renderToStaticMarkup(page);
  assert.match(html, /정산 검토 · 계산 보류/);
  assert.match(html, /납부 금액을 확정하지 않습니다/);
  assert.doesNotMatch(html, />0원</);
});


test("member draft comparisons ignore action metadata and assigned participation ID", () => {
  const { memberFormSnapshot } = load("src/lib/member-form-state.ts");
  const initial = new FormData(); initial.set("name", "가상 회원"); initial.set("gender", "M");
  const submitted = new FormData(); submitted.set("gender", "M"); submitted.set("name", "가상 회원");
  submitted.set("$ACTION_ID_test", "action"); submitted.set("participation_id", "created");
  assert.equal(memberFormSnapshot(initial), memberFormSnapshot(submitted));
  assert.notEqual(memberFormSnapshot(initial), memberFormSnapshot(submitted, {name: "gender", value: "F"}));
  assert.equal(memberFormSnapshot(initial), memberFormSnapshot(submitted, {name: "gender", value: "M"}));
});

test("workout guidance distinguishes missing, pending, incomplete and out-of-period participation", () => {
  const { workoutParticipationGuidance } = load("src/lib/workout-participation-guidance.ts");
  const guidance = (...args) => workoutParticipationGuidance(...args, registeredPeriods);
  const base = {member_id: "member", year: 2026, half: "2", status: "confirmed", starts_at: "2026-07-01", ends_at: "2026-12-31"};
  assert.equal(guidance([base], "member", "2026-12-02"), null);
  assert.equal(guidance([], "member", ""), null);
  assert.match(guidance([], "member", "2026-12-02").reason, /등록되지/);
  assert.match(guidance([{...base, status: "pending"}], "member", "2026-12-02").reason, /미확정/);
  assert.match(guidance([{...base, starts_at: null}], "member", "2026-12-02").reason, /시작일과 종료일/);
  assert.match(guidance([{...base, ends_at: "2026-10-01"}], "member", "2026-12-02").reason, /참여 기간/);
  assert.equal(guidance([], "member", "2027-01-02").href, "/members/member/edit?year=2027&half=1#participation");
  // Preserve the server's existing week-overlap rule at the semester boundary.
  assert.equal(guidance([base], "member", "2027-01-02"), null);
});

test("roster pointer drag has one centered preview, cancels cleanly and stages a member only on a valid release", () => {
  // Isolated event/DOM doubles exercise the component handlers, not a real browser or DB.
  const slots = [], effects = [], previews = [], classes = new Set(), listeners = new Map();
  let cursor = 0, mounting = true, tree, saves = 0;
  const stateHook = initial => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = typeof initial === "function" ? initial() : initial;
    return [slots[index], value => { slots[index] = typeof value === "function" ? value(slots[index]) : value; }];
  };
  const localLoad = createLoader({
    react: { ...React, useState: stateHook, useRef: value => stateHook(() => ({current: value}))[0],
      useCallback: callback => callback, useEffect: effect => { if (mounting) effects.push(effect); },
      useActionState: (_, initial) => [initial, () => { saves++; }, false] },
    "next/navigation": { useRouter: () => ({refresh() {}}) },
    "@/components/member-form-guard": {useMemberFormGuard: () => () => {}},
    "@/components/operation-period-picker": {OperationPeriodPicker: "period-picker"},
    "@/components/ui/button": {Button: "button"},
    "@/components/ui/toast": {showSuccessToast() {}},
  });
  const {MemberParticipationTransfer} = localLoad("src/components/member-participation-transfer.tsx");
  const props = {
    action: async () => { saves++; throw new Error("Drag must not save"); }, period, periods: registeredPeriods,
    members: [{id: "fake", name: "가상 회원"}],
    sources: [{id: "previous", member_id: "fake", year: 2026, half: "2", target_sessions: null, target_minutes: 60}],
  };
  const find = predicate => {
    const visit = node => {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) return node.map(visit).find(Boolean);
      return predicate(node) ? node : visit(node.props?.children);
    };
    return visit(tree);
  };
  const targetChild = {}, targetElement = {contains: element => element === targetChild};
  const captured = new Set();
  const rowElement = {setPointerCapture: id => captured.add(id), hasPointerCapture: id => captured.has(id), releasePointerCapture: id => captured.delete(id)};
  const pointer = (x, y, overrides = {}) => ({pointerId: 1, isPrimary: true, pointerType: "mouse", button: 0, buttons: 1,
    clientX: x, clientY: y, target: {closest: () => null}, currentTarget: rowElement,
    preventDefault() { this.prevented = true; }, ...overrides});
  const oldDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  globalThis.document = {
    documentElement: {clientWidth: 1200},
    body: {append: node => previews.push(node), classList: {add: value => classes.add(value), remove: value => classes.delete(value)}},
    createElement: () => ({style: {}, offsetWidth: 280, offsetHeight: 120, children: [], setAttribute() {},
      append(...nodes) {this.children.push(...nodes);}, remove() {const i = previews.indexOf(this); if (i >= 0) previews.splice(i, 1);}}),
    elementFromPoint: (x, y) => x >= 600 && x <= 1100 && y >= 80 && y <= 700 ? targetChild : null,
    addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener: name => listeners.delete(name),
  };
  globalThis.window = {innerHeight: 800, addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: name => listeners.delete(name), setTimeout: () => 0, clearTimeout() {}};
  const render = () => {
    cursor = 0;
    tree = MemberParticipationTransfer(props);
    find(node => node.props?.["aria-label"] === "이번 참여 명단").props.ref.current = targetElement;
    mounting = false;
    return find(node => node.props?.className?.startsWith("member-transfer-row")).props;
  };
  const selected = () => JSON.parse(find(node => node.props?.name === "members").props.value);
  let cleanup = [];
  try {
    let row = render();
    cleanup = effects.map(effect => effect()).filter(Boolean);
    assert.equal(row.draggable, false);
    const native = pointer(200, 200); row.onDragStart(native); assert.equal(native.prevented, true);

    // A click, the add button, and touch scrolling must not start a drag.
    row.onPointerDown(pointer(200, 200));
    row.onPointerMove(pointer(202, 202));
    assert.equal(previews.length, 0);
    row.onPointerUp(pointer(202, 202));
    for (const override of [{target: {closest: () => ({tagName: "BUTTON"})}}, {pointerType: "touch"}, {button: 2}]) {
      row.onPointerDown(pointer(200, 200, override)); row.onPointerMove(pointer(700, 300));
      assert.equal(captured.size, 0); assert.equal(previews.length, 0);
    }

    // Releasing outside, Escape, cancellation and lost focus must not add anyone.
    for (const cancel of [
      () => row.onPointerUp(pointer(300, 300)),
      () => listeners.get("keydown")({key: "Escape", preventDefault() {}}),
      () => row.onPointerCancel(),
      () => listeners.get("blur")(),
      () => row.onLostPointerCapture(pointer(700, 300)),
    ]) {
      row.onPointerDown(pointer(200, 200)); row.onPointerMove(pointer(700, 300));
      assert.equal(previews.length, 1);
      assert.equal(previews[0].style.transform, "translate3d(560px, 240px, 0)");
      row.onPointerMove(pointer(840, 400));
      assert.equal(previews.length, 1);
      assert.equal(previews[0].style.transform, "translate3d(700px, 340px, 0)");
      cancel(); row = render();
      assert.equal(previews.length, 0); assert.equal(captured.size, 0); assert.equal(classes.size, 0);
      assert.deepEqual(selected(), []);
    }

    row.onPointerDown(pointer(200, 200)); row.onPointerMove(pointer(700, 300));
    row.onPointerUp(pointer(700, 300, {pointerId: 2})); // Another pointer cannot drop this card.
    assert.equal(previews.length, 1);
    row.onPointerUp(pointer(700, 300)); row = render();
    assert.equal(previews.length, 0); assert.equal(selected().length, 1);
    assert.equal(selected()[0].memberId, "fake");
    assert.equal(selected()[0].targetSessions, ""); assert.equal(selected()[0].targetMinutes, "60");
    row.onPointerDown(pointer(200, 200)); row.onPointerMove(pointer(700, 300));
    assert.equal(previews.length, 0); assert.equal(saves, 0);

    // Target-period selection preserves edits and updates the submitted destination.
    find(node => node.props?.["aria-label"] === "가상 회원 주간 목표 횟수").props.onChange({target: {value: "3"}});
    render();
    find(node => node.props?.label === "등록할 기간").props.onChange({year: 2028, half: "2"});
    render();
    assert.equal(find(node => node.props?.name === "year").props.value, 2028);
    assert.equal(find(node => node.props?.name === "half").props.value, "2");
    assert.equal(selected()[0].targetSessions, "3");
    assert.equal(selected()[0].startsAt, "2028-07-01");
    assert.equal(selected()[0].endsAt, "2028-12-31");
    assert.deepEqual(find(node => node.props?.label === "불러올 기간").props.value, {year: 2026, half: "2"});
    find(node => node.props?.label === "등록할 기간").props.onChange({year: 2026, half: "2"});
    render();
    assert.deepEqual(selected(), [], "members already in the chosen destination must be excluded");
    assert.equal(saves, 0);
  } finally {
    cleanup.forEach(dispose => dispose());
    if (oldDocument) Object.defineProperty(globalThis, "document", oldDocument); else delete globalThis.document;
    if (oldWindow) Object.defineProperty(globalThis, "window", oldWindow); else delete globalThis.window;
  }
});
