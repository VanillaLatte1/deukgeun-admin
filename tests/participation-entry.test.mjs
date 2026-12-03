import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createLoader} from './load-typescript.mjs';
const load=createLoader();
const {entryStart,entrySelection,entryExemptionHint,midwayWeeks}=load('src/lib/participation-entry.ts');
const {parseParticipationInput}=load('src/lib/participation-input.ts');
const {getSettlementPeriod}=load('src/lib/settlement-period.ts');
const period={...getSettlementPeriod(2026,'2'),startsAt:'2026-07-20',endsAt:'2026-12-12',workoutProofEndsAt:'2026-12-12'};
function input(values={}) {
  const f=new FormData();
  for(const [key,value] of Object.entries({year:'2026',half:'2',entry_mode:'semester',...values}))f.set(key,value);
  return f;
}

test('entry mode derives dates on the server and cannot be overridden by hidden dates or an early end',()=>{
  const regular=parseParticipationInput(input({starts_at:'2026-10-18',ends_at:'2026-11-01',end_mode:'custom',entry_week:'invalid'}),period);
  assert.equal(regular.starts_at,'2026-07-20');assert.equal(regular.ends_at,'2026-12-12');
  assert.equal(regular.status,'confirmed');
  assert.equal(parseParticipationInput(input({status:'pending'}),period).status,'confirmed');
  const midway=parseParticipationInput(input({entry_mode:'midway',entry_week:'2026-10-18',starts_at:'invalid',ends_at:'invalid'}),period);
  assert.equal(midway.starts_at,'2026-10-18');assert.equal(midway.ends_at,'2026-12-12');
  for(const changes of [{entry_mode:''},{entry_mode:'other'},...['','2026-07-19','2026-10-20','2026-12-13','2026-02-30'].map(entry_week=>({entry_mode:'midway',entry_week}))]) {
    assert.throws(()=>parseParticipationInput(input(changes),period));
  }
});

test('week choices use actual operating dates, exclude the opening week and handle short and year-crossing periods',()=>{
  assert.equal(midwayWeeks(period)[0],'2026-07-26');assert.equal(midwayWeeks(period).at(-1),'2026-12-06');
  assert.deepEqual(entrySelection(period,'2026-07-20'),{entryMode:'semester',entryWeek:''});
  assert.deepEqual(entrySelection(period,'2026-10-20'),{entryMode:'midway',entryWeek:'2026-10-18'});
  assert.equal(entryExemptionHint(period,'semester',''),'');
  assert.match(entryExemptionHint(period,'midway','2026-10-18'),/10월 25일/);
  assert.match(entryExemptionHint(period,'midway','2026-12-06'),/반기 종료까지/);
  assert.deepEqual(midwayWeeks({...period,endsAt:'2026-07-25'}),[]);
  const cross={...period,startsAt:'2026-12-28',endsAt:'2027-01-09'};
  assert.deepEqual(midwayWeeks(cross),['2027-01-03']);
  assert.equal(entryStart(cross,'midway','2027-01-03'),'2027-01-03');
});
