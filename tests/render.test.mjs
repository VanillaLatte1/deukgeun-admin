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

test("action feedback dismisses only one response and reopens repeated errors without changing the result", () => {
  let dismissed = null;
  const modalLoad = createLoader({
    react: {...React, useState: () => [dismissed, value => { dismissed = value; }]},
    "@/components/modal": {NoticeModal: "notice-modal"},
  });
  const Feedback = modalLoad("src/components/action-feedback-modal.tsx").ActionFeedbackModal;
  const initial = {ok:false,message:"",submittedAt:0};
  assert.equal(Feedback({state:initial}).props.open, false);
  const failed = Object.freeze({ok:false,message:"개인 목표 인증 날짜를 해당 반기의 인증 기간 안으로 입력하세요.",submittedAt:1});
  const first = Feedback({state:failed});
  assert.equal(first.props.open, true);
  assert.equal(first.props.description, failed.message);
  first.props.onClose();
  assert.equal(Feedback({state:failed}).props.open, false);
  // A second response can have the same message and timestamp; it is still a new attempt.
  const retry = {...failed};
  assert.equal(Feedback({state:retry}).props.open, true);
  assert.equal(Feedback({state:retry,enabled:false}).props.open, false);
  const success = {ok:true,message:"주간 제외를 등록했습니다.",submittedAt:2};
  assert.equal(Feedback({state:success}).props.title, "처리 완료");
  assert.equal(failed.ok, false);
});

test("shared select retains named values, zero, required empties and disabled form controls", () => {
  const {Select} = load("src/components/ui/select.tsx");
  const options = [React.createElement("option", {key:"empty",value:"",disabled:true}, "선택"),
    React.createElement(React.Fragment, {key:"values"}, React.createElement("option", {value:0}, "0회"), React.createElement("option", {value:"3"}, "3회"))];
  const render = props => renderToStaticMarkup(React.createElement(Select, {name:"sessions",...props}, options));
  const field = html => html.match(/<input\b[^>]*name="sessions"[^>]*>/)?.[0] ?? "";
  const zero = render({defaultValue:0,required:true});
  assert.match(field(zero), /required=""/);
  assert.match(field(zero), /value="0"/);
  assert.match(zero, /class="app-select-value">0회/);
  assert.equal((zero.match(/name="sessions"/g) ?? []).length, 1);
  const empty = field(render({value:"",required:true}));
  assert.match(empty, /required=""/);
  assert.match(empty, /value=""/);
  const disabled = field(render({value:"3",disabled:true}));
  assert.match(disabled, /disabled=""/);
  assert.match(disabled, /value="3"/);
});

test("personal goals render multiple measurement and practice fields without submitting duplicate selector state", () => {
  const { PersonalGoalsEditor } = load("src/components/personal-goals-editor.tsx");
  const initialGoals = [
    {id:"00000000-0000-4000-8000-000000000001",type:"measurement",metric:"skeletal_muscle",baseline:25.71,target:26.71},
    {id:"00000000-0000-4000-8000-000000000002",type:"practice",weekly_sessions:1,minutes_per_session:40},
  ];
  const html = renderToStaticMarkup(React.createElement(PersonalGoalsEditor, {initialGoals,onValueChange(){}}));
  assert.match(html, /목표 추가/);
  assert.match(html, /개인 목표 2/);
  assert.match(html, /value="25.71"/);
  assert.match(html, /value="26.71"/);
  assert.match(html, /운동 실천/);
  assert.match(html, /1회 운동 시간\(분\)/);
  assert.equal((html.match(/name="personal_goals"/g) ?? []).length, 1);
  assert.doesNotMatch(html, /name="goal-(type|metric)-/);
});

test("legacy goal original text remains visible without submitting inferred measurements", () => {
  const { PersonalGoalsEditor } = load("src/components/personal-goals-editor.tsx");
  const original = {title:"체지방량 <goal>",value:"1",note:null};
  const html = renderToStaticMarkup(React.createElement(PersonalGoalsEditor, {legacyFinalGoal:original,onValueChange(){}}));
  assert.match(html, /목표명/);
  assert.match(html, /value="체지방량 &lt;goal&gt;"/);
  assert.match(html, /value="1"/);
  assert.equal((html.match(/readOnly=""/g) ?? []).length, 2);
  assert.doesNotMatch(html, /시작 수치|목표 수치|매주 운동 횟수/);
  const hidden = html.match(/name="personal_goals" value="([^"]*)"/)[1].replaceAll("&quot;", '"').replaceAll("&amp;", "&");
  assert.deepEqual(JSON.parse(hidden), []);
  assert.doesNotMatch(html, /등록된 개인 목표가 없습니다|name="legacy_final_goal"/);
});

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
  assert.match(html, /name="entry_mode"/);
  assert.doesNotMatch(html, /type="date" name="starts_at"|중도 종료 설정/);
  assert.doesNotMatch(html, /member-first-week-policy|주중 신규 참여 시 첫 주 면제/);
  assert.doesNotMatch(html, /첫 주·마지막 주의 목표 계산|기준 미정\(판정 보류\)|주간 목표 그대로 적용/);
  assert.match(html, /name="goal_proof_achieved"/);
  assert.match(html, /name="goal_proof_date"/);
  assert.doesNotMatch(html, /evidence_note|goal_proof_note|참여·목표 확인 근거|인증 메모/);
});

test("new member form includes profile, goals and participation in one submit", () => {
  const { MemberDetailForm } = load("src/components/member-detail-form.tsx");
  const html = renderToStaticMarkup(React.createElement(MemberDetailForm, {
    action: async () => ({}), submitLabel: "회원 등록", registrationId: "new-member", settlementPeriod: period, periods: registeredPeriods,
  }));
  for (const name of ["name", "gender", "member_id", "target_sessions", "target_minutes", "starts_at", "ends_at", "penalty_amount"]) assert.match(html, new RegExp(`name="${name}"`));
  assert.equal((html.match(/<form /g) ?? []).length, 1);
  assert.doesNotMatch(html, /공통 회원|기존 회원/);
  assert.doesNotMatch(html, /name="(?:overall_goal_achieved|goal_proof_achieved|goal_proof_date)"/);
  assert.doesNotMatch(html, /evidence_note|goal_proof_note|참여·목표 확인 근거|인증 메모/);
  assert.doesNotMatch(html, /최종 목표·정산|운동 증적|증적 날짜|증적 메모/);
  assert.match(html, /벌금액 설정/);
  assert.match(html, /type="hidden" name="ends_at" value="2027-06-30"/);
  assert.match(html, /name="end_mode" value="semester"/);
  assert.doesNotMatch(html, /참여 종료일|중도 종료 설정/);
  assert.match(html, /name="entry_mode"/);
  assert.doesNotMatch(html, /member-first-week-policy|주중 신규 참여 시 첫 주 면제/);
  assert.doesNotMatch(html, /주간 목표 그대로 적용|기준 미정\(판정 보류\)/);
});

test("entry week preview distinguishes regular Monday starters from midway and Sunday entries", () => {
  const {MemberDetailForm}=load("src/components/member-detail-form.tsx");
  const settlementPeriod={...legacyPeriod(2026,"2"),startsAt:"2026-07-20",endsAt:"2026-12-12",workoutProofEndsAt:"2026-12-12"};
  const participation={id:"current",member_id:"fake",year:2026,half:"2",status:"confirmed",starts_at:"2026-07-20",ends_at:"2026-12-12"};
  const props={action:async()=>({}),submitLabel:"저장",settlementPeriod,periods:[settlementPeriod],member:{id:"fake",name:"가상 회원"},participation};
  const render=changes=>renderToStaticMarkup(React.createElement(MemberDetailForm,{...props,...changes}));
  const regular=render({});
  assert.match(regular,/name="entry_mode"[^>]*value="semester"/);
  assert.match(regular,/시작부터 참여/);
  assert.doesNotMatch(regular,/참여 확인 상태|name="status"|참여 시작 주차/);
  assert.doesNotMatch(regular,/부터 목표 적용|중도 종료 설정/);
  for(const starts_at of ["2026-10-18","2026-10-20"]){
    const html=render({participation:{...participation,starts_at}});
    assert.match(html,/참여 주차 면제 · 10월 25일\(일\)부터 목표 적용/);
    assert.match(html,/name="entry_week"[^>]*value="2026-10-18"/);
    assert.match(html,/2026-10-18 ~ 2026-10-24/);
    assert.match(html,/참여 시작 주차/);
  }
  assert.match(render({participation:{...participation,starts_at:"2026-12-06"}}),/반기 종료까지 목표 판정 제외/);
  assert.match(render({participation:{...participation,status:"pending",starts_at:"2026-10-20"}}),/참여 주차 면제/);
});

test("member page shows only the selected year and half registrations, including pending participants", async () => {
  const members = [
    {id: "first", name: "상반기 전용", gender: "F"},
    {id: "second", name: "하반기 전용", gender: "M"},
    {id: "both", name: "양쪽 등록", gender: "F"},
    {id: "pending", name: "확인 대기", gender: "M"},
    {id: "next-year", name: "다음 연도", gender: "M"},
    {id: "unregistered", name: "등록 없는 회원", gender: "F"},
  ];
  const registrations = [
    ["first", 2026, "1"], ["second", 2026, "2"],
    ["both", 2026, "1"], ["both", 2026, "2"],
    ["pending", 2026, "2"], ["next-year", 2027, "2"],
  ].map(([member_id, year, half]) => ({
    member_id, year, half, status: member_id === "pending" ? "pending" : "confirmed",
    starts_at: null, ends_at: null, target_sessions: null, target_minutes: null,
    overall_goal_achieved: null, personal_goals: [],
  }));
  const pageLoad = createLoader({
    "@/lib/operation-periods-server": {listOperationPeriods: async () => registeredPeriods},
    "@/lib/supabase-server": {isSupabaseReady: () => true},
    "next/navigation": {useRouter: () => ({push() {}, refresh() {}})},
    "@/lib/data": {
      getPenaltyDocumentData: async (year, half) => {
        assert.equal(typeof year, "number"); assert.ok(["1", "2"].includes(half));
        return {range: {selectedWeekStart: ""}, summaries: registrations.filter(row => row.year === year && row.half === half).map(participation => ({
          participation, member: members.find(member => member.id === participation.member_id), totalFineAmount: null, finalFineAmount: null,
        }))};
      },
    },
  });
  for (const [year, half, expected] of [
    [2026, "2", ["second", "both", "pending"]], [2026, "1", ["first", "both"]],
    [2027, "2", ["next-year"]], [2027, "1", []],
  ]) {
    const page = await pageLoad("src/app/members/page.tsx").default({searchParams: Promise.resolve({year: String(year), half})});
    const html = renderToStaticMarkup(page);
    assert.match(html, new RegExp(`data-slot="badge"[^>]*>${expected.length}명`));
    for (const member of members) assert.equal(html.includes(`${member.name} 회원 정보 수정`), expected.includes(member.id), `${year}-${half}: ${member.id}`);
    assert.doesNotMatch(html, /선택 반기 미등록/);
    assert.doesNotMatch(html, /참여 확정|참여 미확정/);
    if (!expected.length) assert.match(html, /등록된 회원이 없습니다/);
  }
});

test("member list carries the selected semester into both registration routes and their return links", () => {
  const { MembersManager } = load("src/components/members-manager.tsx");
  const html = renderToStaticMarkup(React.createElement(MembersManager, {
    settlementPeriodLabel: period.label, periodQuery: "year=2027&half=1", members: [{ id: "fake", name: "가상 회원", genderLabel: "남성", finalGoalStatusLabel: "미확정", settlementLabel: "계산 보류", finalFineLabel: "최종 목표 벌금 미확정", targetSessionsLabel: "미확정", targetMinutesLabel: "미확정", createdAtLabel: "미확정 ~ 미확정", hasParticipation: true }],
  }));
  assert.match(html, /신규 회원 등록/); assert.match(html, /이전 명단에서 추가/);
  assert.match(html, /\/members\/new\?year=2027&amp;half=1&amp;returnYear=2027&amp;returnHalf=1/);
  assert.match(html, /\/members\/new\?mode=participation&amp;year=2027&amp;half=1&amp;returnYear=2027&amp;returnHalf=1/);
  assert.match(html, /\/penalty-documents\?member=fake&amp;year=2027&amp;half=1/);
});

test("both registration routes initialize the selected semester, including old return-only links", async () => {
  const pageLoad = createLoader({
    "@/lib/operation-periods-server": {listOperationPeriods: async () => registeredPeriods},
    "next/navigation": {useRouter: () => ({replace() {}, refresh() {}})},
    "@/lib/supabase-server": {isSupabaseReady: () => true},
    "@/lib/data": {listMembers: async () => [], listParticipations: async () => []},
    "@/app/members/actions": {createMemberAction: async () => ({}), addExistingMembersAction: async () => ({})},
  });
  for (const mode of [undefined, "participation"]) {
    for (const target of [{}, {year: "2027", half: "1"}]) {
      const page = await pageLoad("src/app/members/new/page.tsx").default({searchParams: Promise.resolve({mode, returnYear: "2040", returnHalf: "1", ...target})});
      const html = renderToStaticMarkup(page);
      assert.match(html, /aria-label="등록할 기간"/);
      assert.match(html, /href="\/members\?year=2040&amp;half=1"/);
      assert.match(html, new RegExp(`name="year" value="${target.year ?? 2040}"`));
      assert.match(html, /name="half" value="1"/);
      assert.doesNotMatch(html, /참여 확인 상태|name="status"/);
      if (mode) assert.match(html, /aria-label="불러올 기간"/);
    }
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
    "@/components/participation-entry-fields": {ParticipationEntryFields: "entry-fields"},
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
    const entry=find(node=>node.type==="entry-fields").props.value;
    form.set("entry_mode",entry.entryMode); form.set("entry_week",entry.entryWeek);
    await find(node => node.type === "form").props.action(form);
    render();
  };
  render();
  const entry = () => find(node=>node.type === "entry-fields").props;
  const changeEntry = value => {entry().onChange(value);render();};
  assert.deepEqual(entry().value,{entryMode:"semester",entryWeek:""});
  assert.equal(find(node => node.props?.name === "starts_at").props.value,"2027-01-01");
  find(node => node.props?.label === "등록할 기간").props.onChange({year:2028,half:"2"});render();
  assert.equal(find(node => node.props?.name === "starts_at").props.value,"2028-07-01");
  assert.equal(find(node => node.props?.name === "ends_at").props.value,"2028-12-31");
  find(node => node.props?.label === "등록할 기간").props.onChange({year:2027,half:"1"});render();
  changeEntry({entryMode:"midway",entryWeek:"2027-01-03"});
  assert.equal(find(node => node.props?.name === "starts_at").props.value,"2027-01-03");
  assert.equal(find(node => node.props?.name === "status"), undefined);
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
  assert.equal(submitted.get("starts_at"), "", "a midway entrant must choose a week in the new semester");
  assert.equal(submitted.get("ends_at"), "2028-12-31"); assert.equal(submitted.get("end_mode"), "semester");
  assert.equal(submitted.has("participation_id"), false);
  assert.equal(find(node => node.props?.name === "participation_id"), undefined);
});

test("editing uses the semester end without an editable end and keeps entry selection on save failure", async () => {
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
    "@/components/participation-entry-fields": {ParticipationEntryFields: "entry-fields"},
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
  render();
  assert.equal(field("ends_at").type,"hidden"); assert.equal(field("ends_at").value,"2027-06-30");
  assert.equal(field("end_mode").value,"semester");
  assert.equal(find(node=>node.props?.label==="참여 반기").props.hrefForPeriod({year:2027,half:"2"}),"/members/fake/edit?year=2027&half=2");
  assert.equal(find(node=>node.type==="button"&&node.props.children==="중도 종료 설정"),undefined);
  find(node=>node.type==="entry-fields").props.onChange({entryMode:"midway",entryWeek:"2027-04-04"});render();
  const form=new FormData();
  for(const name of ["year","half","starts_at","ends_at","end_mode"])form.set(name,String(field(name).value));
  form.set("entry_mode","midway");form.set("entry_week","2027-04-04");
  await find(node=>node.type==="form").props.action(form);render();
  assert.equal(submitted.get("ends_at"),"2027-06-30");
  assert.equal(field("starts_at").value,"2027-04-04");
  assert.deepEqual(find(node=>node.type==="entry-fields").props.value,{entryMode:"midway",entryWeek:"2027-04-04"});
  assert.equal(participation.ends_at,"2027-04-20","existing records are untouched until a successful save");
});

test("pending penalty document never renders an unknown total as zero or a final bill", async () => {
  const participation = {
    id: "p", member_id: "fake", year: 2027, half: "1", status: "pending", starts_at: null, ends_at: null,
    target_sessions: null, target_minutes: null, overall_goal_achieved: null, penalty_amount: null,
    goal_proof_achieved: null, goal_proof_date: null, partial_week_policy: "pending",
  };
  const summary = load("src/lib/participation.ts").calculateParticipation(participation, [], [], "2027-01-01", "2027-01-02");
  const pageLoader = createLoader({
    "@/lib/operation-periods-server": {listOperationPeriods: async () => registeredPeriods},
    "next/navigation": { useRouter: () => ({ push() {}, refresh() {} }) },
    "@/lib/data": { WEEKLY_SHORTFALL_FINE_AMOUNT: 10000, getSelectedPenaltyDocumentData: async () => ({
      periods: registeredPeriods, period, members: [{id:"fake",name:"가상 회원"}],
      range: { label: period.label, settlementPeriod: period, periods: registeredPeriods, from: "2027-01-01", to: "2027-01-02" },
      selectedSummary: { ...summary, participation, member: { id: "fake", name: "가상 회원" } },
    }) },
  });
  const page = await pageLoader("src/app/penalty-documents/page.tsx").default({ searchParams: Promise.resolve({ year: "2027", half: "1" }) });
  const html = renderToStaticMarkup(page);
  assert.match(html, /정산 검토 · 계산 보류/);
  assert.match(html, /납부 금액을 확정하지 않습니다/);
  assert.doesNotMatch(html, />0원</);
});


test("member list and printed document show accrued fines before and after final decisions", async () => {
  const base = {id: "p", member_id: "fake", year: 2027, half: "1", status: "confirmed", starts_at: "2027-01-01", ends_at: "2027-06-26", target_sessions: 1, target_minutes: 40, overall_goal_achieved: null, penalty_amount: 100000, goal_proof_achieved: null, goal_proof_date: null, partial_week_policy: "pending"};
  for (const [changes, expected, pending] of [
    [{penalty_amount: null}, "10,000원", true],
    [{overall_goal_achieved: true, penalty_amount: null}, "10,000원", false],
    [{overall_goal_achieved: false, goal_proof_achieved: false}, "110,000원", false],
    [{overall_goal_achieved: false, goal_proof_achieved: true, goal_proof_date: "2027-06-15"}, "60,000원", false],
    [{overall_goal_achieved: false}, "10,000원", true],
  ]) {
    const participation = {...base, ...changes};
    const summary = load("src/lib/participation.ts").calculateParticipation(participation, [], [], "2027-01-03", "2027-01-09");
    const pageLoad = createLoader({
      "@/lib/operation-periods-server": {listOperationPeriods: async () => registeredPeriods},
      "@/lib/supabase-server": {isSupabaseReady: () => true},
      "next/navigation": {useRouter: () => ({push() {}, refresh() {}})},
      "@/lib/data": {WEEKLY_SHORTFALL_FINE_AMOUNT: 10000, getPenaltyDocumentData: async () => ({
        range: {label: period.label, settlementPeriod: period, from: "2027-01-03", to: "2027-01-09"},
        summaries: [{...summary, participation, member: {id: "fake", name: "가상 회원", gender: "M"}}],
      }), getSelectedPenaltyDocumentData: async (...args) => {
        assert.equal(args.length, 2);
        assert.equal(args[1], "fake");
        return {
        periods: registeredPeriods, period, members: [{id:"fake",name:"가상 회원"}],
        range: {label: period.label, settlementPeriod: period, from:"2027-01-03",to:"2027-01-09"},
        selectedSummary:{...summary,participation,member:{id:"fake",name:"가상 회원",gender:"M"}},
      }; }},
    });
    const params = {searchParams: Promise.resolve({year: "2027", half: "1", member: "fake", weekStart: "2027-01-03"})};
    const members = renderToStaticMarkup(await pageLoad("src/app/members/page.tsx").default(params));
    const document = renderToStaticMarkup(await pageLoad("src/app/penalty-documents/page.tsx").default(params));
    assert.ok(members.includes(`<td>${expected}<br/>`));
    assert.ok(document.includes(`<th>현재 누적 벌금</th><td>${expected}</td>`));
    assert.ok(document.includes(`${period.startsAt} ~ ${period.endsAt}`));
    assert.match(document, /종료된 주차를 기준/);
    assert.doesNotMatch(document, /기준 주차|name="weekStart"|2027-01-03 ~ 2027-01-09/);
    assert.doesNotMatch(members, /누적 벌금:|weekly-exceptions-subcopy|참여 확정|참여 미확정/);
    assert.doesNotMatch(members, /계산 보류/); assert.doesNotMatch(document, /계산 보류|납부 금액을 확정하지 않습니다/);
    if (pending) {
      assert.match(members, /최종 목표 벌금 미확정/);
      assert.match(document, /누적 벌금 내역|누적 금액에 미반영/);
      assert.doesNotMatch(document, /최종 목표 벌금 0원/);
    } else if (participation.overall_goal_achieved) assert.match(document, /최종 목표 벌금 0원 · 추가 없음/);
  }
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
    find(node => node.props?.["aria-label"] === "가상 회원 주간 목표 횟수").props.onValueChange("3");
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
