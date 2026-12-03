import {test} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createLoader} from './load-typescript.mjs';

const load=createLoader();
const {compareSortValues,sortTableRows,nextTableSort}=load('src/lib/table-sort.ts');
const {memberSortAccessors}=load('src/lib/member-table.ts');
const {parseDashboardSort,sortDashboardRows,dashboardSortAccessors}=load('src/lib/dashboard-sort.ts');

test('sorting uses numeric and Korean values, retains ties, and keeps unknowns after zero in both directions',()=>{
  const rows=[{id:'ten',value:10000},{id:'unknown',value:null},{id:'two',value:2000},{id:'same',value:2000},{id:'zero',value:0},{id:'invalid',value:NaN}];
  const original=structuredClone(rows), values={value:row=>row.value};
  assert.deepEqual(sortTableRows(rows,values,{key:'value',direction:'asc'}).map(r=>r.id),['zero','two','same','ten','unknown','invalid']);
  assert.deepEqual(sortTableRows(rows,values,{key:'value',direction:'desc'}).map(r=>r.id),['ten','two','same','zero','unknown','invalid']);
  assert.deepEqual(rows,original);
  assert.ok(compareSortValues('가2','가10','asc')<0);
  assert.ok(compareSortValues('가람','나래','asc')<0);
  for(const value of [null,undefined,'',NaN,Infinity])for(const direction of ['asc','desc'])assert.ok(compareSortValues(value,0,direction)>0);
  assert.deepEqual(nextTableSort(null,'value'),{key:'value',direction:'asc'});
  assert.deepEqual(nextTableSort({key:'value',direction:'asc'},'value'),{key:'value',direction:'desc'});
  assert.deepEqual(nextTableSort({key:'value',direction:'desc'},'value'),{key:'value',direction:'asc'});
  assert.deepEqual(nextTableSort({key:'value',direction:'desc'},'name'),{key:'name',direction:'asc'});
});

test('member sorting keeps simple fields and uses raw goal numbers instead of display strings',()=>{
  const rows=[
    {id:'late',name:'나래',genderLabel:'여성',targetSessions:3,targetMinutes:120},
    {id:'early',name:'가람',genderLabel:'남성',targetSessions:1,targetMinutes:40},
    {id:'unknown',name:'다온',genderLabel:'-',targetSessions:null,targetMinutes:null},
  ];
  assert.deepEqual(Object.keys(memberSortAccessors),['name','gender','targetSessions','targetMinutes']);
  for(const key of Object.keys(memberSortAccessors))assert.equal(sortTableRows(rows,memberSortAccessors,{key,direction:'asc'})[0].id,'early',key);
  assert.equal(sortTableRows(rows,memberSortAccessors,{key:'targetMinutes',direction:'desc'})[0].id,'late');
  assert.equal(sortTableRows(rows,memberSortAccessors,{key:'gender',direction:'desc'}).at(-1).id,'unknown');
});

test('dashboard sorting accepts name and status and rejects removed goal, day, count and time URLs',()=>{
  const row=(id,name,changes={})=>({member:{id,name},targetSessions:2,doneSessions:1,recordedSessions:1,recordedMinutes:40,days:Array.from({length:7},()=>({count:0,inPeriod:true})),...changes});
  const rows=[row('a','가람',{recordedSessions:10,recordedMinutes:20,doneSessions:2}),row('b','나래',{recordedSessions:2,recordedMinutes:120,days:Array.from({length:7},(_,i)=>({count:i===1?3:0,inPeriod:true}))}),row('c','다온',{targetSessions:null,days:[]})];
  assert.equal(parseDashboardSort('__proto___asc'),null);assert.equal(parseDashboardSort('name_bad'),null);assert.equal(parseDashboardSort('unknown_desc'),null);
  for(let day=0;day<7;day++)for(const direction of ['asc','desc'])assert.equal(parseDashboardSort(`day${day}_${direction}`),null);
  for(const key of ['progress','target','done','minutes'])for(const direction of ['asc','desc'])assert.equal(parseDashboardSort(`${key}_${direction}`),null);
  for(const key of Object.keys(dashboardSortAccessors))for(const direction of ['asc','desc'])assert.deepEqual(parseDashboardSort(`${key}_${direction}`),{key,direction});
  assert.equal(sortDashboardRows(rows,{key:'name',direction:'asc'})[0].member.id,'a');
  assert.equal(sortDashboardRows(rows,{key:'status',direction:'desc'})[0].member.id,'a');
  assert.deepEqual(sortDashboardRows([...rows].reverse(),null).map(row=>row.member.id),['a','b','c']);
});

function findAll(tree,predicate){
  if(!tree||typeof tree!=='object')return [];
  if(Array.isArray(tree))return tree.flatMap(node=>findAll(node,predicate));
  return [...(predicate(tree)?[tree]:[]),...findAll(tree.props?.children,predicate)];
}

function harness(file,exportName,props){
  const slots=[];let cursor=0,tree;
  const state=initial=>{const index=cursor++;if(!(index in slots))slots[index]=typeof initial==='function'?initial():initial;return [slots[index],value=>{slots[index]=typeof value==='function'?value(slots[index]):value;}];};
  const isolated=createLoader({
    react:{...React,useState:state,useRef:value=>state(()=>({current:value}))[0],useMemo:fn=>fn(),useEffect(){},useTransition:()=>[false,fn=>fn()],useActionState:(_,initial)=>[initial,()=>{throw Error('Sorting must not save');},false]},
    'next/navigation':{useRouter:()=>({push(){throw Error('Sorting must not navigate to an editor');},refresh(){}})},
    '@/lib/supabase-server':{createSupabaseAdmin(){throw Error('No DB during sorting');}},
  });
  const Component=isolated(file)[exportName];
  const render=()=>{cursor=0;tree=Component(props);return tree;};
  render();
  return {render,sort(key){const header=findAll(tree,node=>node.props?.columns?.some(c=>c.key===key))[0];assert.ok(header,key);header.props.onSort(key);render();},get tree(){return tree;},rowKeys(){return findAll(findAll(tree,node=>node.type==='tbody')[0],node=>node.type==='tr').map(row=>row.key);}};
}

test('member header clicks toggle order and sort refreshed rows without changing their edit destinations',()=>{
  const members=[{id:'a',name:'가람',targetSessions:3},{id:'b',name:'나래',targetSessions:1},{id:'c',name:'다온',targetSessions:null}].map(r=>({...r,personalGoalLabels:['체중 60 → 58kg'],finalGoalStatusLabel:'미확정',settlementLabel:'10,000원',finalFineLabel:'최종 목표 벌금 미확정',createdAtLabel:'2026-07-20 ~ 2026-12-12',hasParticipation:true}));
  const original=structuredClone(members),props={members,settlementPeriodLabel:'하반기',periodQuery:'year=2026&half=2'};
  const h=harness('src/components/members-table.tsx','MembersTable',props);
  const header=findAll(h.tree,n=>n.type==='thead')[0];
  const html=renderToStaticMarkup(React.createElement('table',null,header));
  assert.equal((html.match(/<th\b/g)??[]).length,8);
  for(const label of ['개인 목표','하반기 정산','참여 기간'])assert.ok(html.includes(`<th scope="col">${label}</th>`));
  assert.doesNotMatch(html,/참여 상태|최종 판정|누적 벌금|최종 목표 벌금|참여 시작일|참여 종료일/);
  const body=renderToStaticMarkup(React.createElement('table',null,findAll(h.tree,n=>n.type==='tbody')[0]));
  for(const text of ['체중 60 → 58kg','최종 판정: 미확정','10,000원','최종 목표 벌금 미확정','2026-07-20 ~ 2026-12-12'])assert.ok(body.includes(text));
  assert.doesNotMatch(body,/참여 확정|참여 미확정/);
  const firstRow=findAll(findAll(h.tree,n=>n.type==='tbody')[0],n=>n.type==='tr')[0];
  const cells=findAll(firstRow,n=>n.type==='td');
  assert.equal(cells[0].props.children,'가람');
  for(const cell of [cells[2]]){
    const content=renderToStaticMarkup(React.createElement('table',null,React.createElement('tbody',null,React.createElement('tr',null,cell))));
    assert.match(content,/member-cell-inline/);assert.match(content,/data-slot="badge"/);assert.doesNotMatch(content,/<br/);
  }
  h.sort('targetSessions');assert.deepEqual(h.rowKeys(),['b','a','c']);
  h.sort('targetSessions');assert.deepEqual(h.rowKeys(),['a','b','c']);
  assert.ok(findAll(h.tree,n=>n.props?.href==='/members/b/edit?year=2026&half=2').length);
  props.members=[...members,{id:'d',name:'라온',targetSessions:5,hasParticipation:true}];h.render();assert.deepEqual(h.rowKeys(),['d','a','b','c']);
  assert.deepEqual(members,original);
});

test('workout sorting compares timestamps and numeric duration while editor remains tied to the clicked record',()=>{
  const workouts=[{id:'a',members:{name:'가람'},created_at:'2026-12-03T10:00:00+09:00',workout_date:'2026-12-03',duration_minutes:120,session_no:2,exercise_type:'general'}, {id:'b',members:{name:'나래'},created_at:'2026-12-03T02:00:00Z',workout_date:'2026-12-02',duration_minutes:10,session_no:1,exercise_type:'running'}];
  const original=structuredClone(workouts),h=harness('src/components/workout-manage-table.tsx','WorkoutManageTable',{workouts});
  h.sort('registered');h.sort('registered');assert.deepEqual(h.rowKeys(),['b','a']);
  h.sort('minutes');assert.deepEqual(h.rowKeys(),['b','a']);
  const firstRow=findAll(findAll(h.tree,n=>n.type==='tbody')[0],n=>n.type==='tr')[0];
  findAll(firstRow,n=>n.props?.children==='수정')[0].props.onClick();h.render();
  assert.equal(findAll(h.tree,n=>n.type==='input'&&n.props.name==='id')[0].props.value,'b');
  assert.deepEqual(workouts,original);
});

test('exception sorting keeps empty reasons last and preserves removal member/week identity',()=>{
  const exceptions=[{member_id:'a',week_start:'2026-11-29',members:{name:'나래'},reason:null},{member_id:'b',week_start:'2026-11-29',members:{name:'가람'},reason:'출장'}];
  const h=harness('src/components/weekly-exception-manager.tsx','WeeklyExceptionManager',{members:[],weekStart:'2026-11-29',period:{year:2026,half:'2'},exceptions});
  h.sort('member');assert.deepEqual(h.rowKeys(),['b-2026-11-29','a-2026-11-29']);
  h.sort('reason');h.sort('reason');assert.deepEqual(h.rowKeys(),['b-2026-11-29','a-2026-11-29']);
  const first=findAll(findAll(h.tree,n=>n.type==='tbody')[0],n=>n.type==='tr')[0];
  assert.equal(findAll(first,n=>n.props?.name==='member_id')[0].props.value,'b');
  assert.equal(findAll(first,n=>n.props?.name==='week_start')[0].props.value,'2026-11-29');
  assert.equal(findAll(first,n=>n.props?.name==='year')[0].props.value,2026);
  assert.equal(findAll(first,n=>n.props?.name==='half')[0].props.value,'2');
});

test('sort headers expose one active direction and native keyboard button/link semantics',()=>{
  const {SortableTableHeader}=load('src/components/sortable-table-header.tsx');
  const props={columns:[{key:'amount',label:'누적 벌금'},{key:'final',label:'최종 벌금'}],sort:{key:'amount',direction:'asc'},onSort(){}};
  const html=renderToStaticMarkup(React.createElement('table',null,React.createElement('thead',null,React.createElement('tr',null,React.createElement(SortableTableHeader,props)))));
  assert.match(html,/aria-sort="ascending"/);assert.match(html,/type="button"/);assert.match(html,/aria-label="누적 벌금 내림차순 정렬"/);
  assert.equal((html.match(/data-sort-active="true"/g)??[]).length,1);
  const link=renderToStaticMarkup(React.createElement(SortableTableHeader,{columns:[{key:'name',label:'회원',href:'/?week=2026-11-29&sort=name_desc&status=pending'}],sort:{key:'name',direction:'asc'}}));
  assert.match(link,/href="\/\?week=2026-11-29&amp;sort=name_desc&amp;status=pending"/);
});
