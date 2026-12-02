import Link from "next/link";
import { Activity, ArrowRight, CalendarDays, Check, ChevronLeft, ChevronRight, CircleAlert, Clock3, Plus, Target, Users } from "lucide-react";

import { SupabaseRequiredPanel } from "@/components/supabase-required-panel";
import { Button, ButtonLink } from "@/components/ui/button";
import { addDays, overlappingWeeks, todayYmd } from "@/lib/calendar";
import { COMMUNITY_START_WEEK, getCurrentWeekStart, getDashboardData, type DashboardMemberRow } from "@/lib/data";
import { getProgressStatus, type ProgressStatus } from "@/lib/progress";
import { isSupabaseReady } from "@/lib/supabase-server";
import { getWorkoutPolicy } from "@/lib/workout-policy";
import { selectOperationPeriod } from "@/lib/operation-period";

type SortKey = "attention" | "name_asc" | "name_desc" | "target_desc" | "done_desc";
type StatusFilter = "all" | ProgressStatus;
type HomeProps = { searchParams?: Promise<{ week?: string | string[]; sort?: string | string[]; status?: string | string[] }> };
const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
const statusNames: Record<ProgressStatus, string> = { complete: "달성", in_progress: "진행 중", pending: "확인 필요", excused: "주간 제외" };

function first(value: string | string[] | undefined) { return (Array.isArray(value) ? value[0] : value)?.trim() ?? ""; }
function shortDate(value: string) { return value.slice(5).replace("-", "."); }
function formatMinutes(minutes: number) {
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  return hours ? `${hours}시간${rest ? ` ${rest}분` : ""}` : `${rest}분`;
}
function rowStatus(row: DashboardMemberRow) { return getProgressStatus(row.doneSessions, row.targetSessions); }
function editLink(row: DashboardMemberRow) { return `/members/${row.member.id}/edit?year=${row.participation.year}&half=${row.participation.half}`; }

function MemberProgress({ row }: { row: DashboardMemberRow }) {
  const status = rowStatus(row);
  if (status === "pending") return <div className="weekly-progress-copy">
    <strong>판정 대기</strong>
    <small>{row.pendingReason}</small>
    <small>목표 {row.participation.target_sessions === null ? "미확정" : `${row.participation.target_sessions}회`} · 기본 {row.targetMinutes === null ? "미확정" : `${row.targetMinutes}분`}</small>
  </div>;
  if (status === "excused") return <div className="weekly-progress-copy"><strong>{row.isFirstWeekExempt ? "첫 주 면제" : "이번 주 목표 제외"}</strong><small>{row.excusedReason || "등록된 운동 기록은 유지됩니다."}</small></div>;
  const target = row.targetSessions!;
  return <div className={`weekly-progress-copy is-${status}`}>
    <div className="weekly-progress-numbers"><strong>{row.doneSessions}<span> / {target}회</span></strong><span>{Math.max(target - row.doneSessions, 0) > 0 ? `${target - row.doneSessions}회 남음` : "목표 달성"}</span></div>
    <progress max={target} value={Math.min(row.doneSessions, target)} aria-label={`${row.member.name} 주간 목표 ${target}회 중 ${row.doneSessions}회 완료`} />
    <small>기본 운동 시간 {row.targetMinutes}분</small>
  </div>;
}

export default async function Home({ searchParams }: HomeProps) {
  if (!isSupabaseReady()) return <SupabaseRequiredPanel />;
  const params = (await searchParams) ?? {};
  const currentWeek = getCurrentWeekStart();
  const weeks = overlappingWeeks(COMMUNITY_START_WEEK, currentWeek);
  const requestedWeek = first(params.week);
  const week = weeks.includes(requestedWeek) ? requestedWeek : currentWeek;
  const weekEnd = addDays(week, 6);
  const today = todayYmd();
  const sortRaw = first(params.sort);
  const sort: SortKey = ["name_asc", "name_desc", "target_desc", "done_desc"].includes(sortRaw) ? sortRaw as SortKey : "attention";
  const statusRaw = first(params.status);
  const selectedStatus: StatusFilter = ["complete", "in_progress", "pending", "excused"].includes(statusRaw) ? statusRaw as ProgressStatus : "all";
  const data = await getDashboardData(week);
  const href = (changes: { week?: string; sort?: SortKey; status?: StatusFilter } = {}) => `/?week=${changes.week ?? week}&sort=${changes.sort ?? sort}&status=${changes.status ?? selectedStatus}`;
  const recordsHref = `/workout-records?week=${week}`;
  const selectedPeriod = selectOperationPeriod(data.periods, {}, weekEnd);
  const periodQuery = selectedPeriod ? `year=${selectedPeriod.year}&half=${selectedPeriod.half}` : "";
  const completeCount = data.memberProgress.filter(item => item.status === "complete").length;
  const hasPending = data.pendingParticipationCount > 0 || data.pendingGoalCount > 0;
  const noRateLabel = hasPending ? "집계 대기" : "대상 없음";
  const statuses: { key: StatusFilter; label: string; count: number }[] = [
    { key: "all", label: "전체", count: data.displayRows.length },
    ...(["pending", "in_progress", "complete", "excused"] as const).map(key => ({ key, label: statusNames[key], count: data.displayRows.filter(row => rowStatus(row) === key).length })),
  ];
  const order = { pending: 0, in_progress: 1, complete: 2, excused: 3 };
  const rows = data.displayRows.filter(row => selectedStatus === "all" || rowStatus(row) === selectedStatus).sort((a, b) => {
    const byName = a.member.name.localeCompare(b.member.name, "ko");
    if (sort === "name_asc") return byName;
    if (sort === "name_desc") return -byName;
    if (sort === "target_desc") return (b.targetSessions ?? -2) - (a.targetSessions ?? -2) || byName;
    if (sort === "done_desc") return b.recordedSessions - a.recordedSessions || byName;
    return order[rowStatus(a)] - order[rowStatus(b)] || Math.max((b.targetSessions ?? 0) - b.doneSessions, 0) - Math.max((a.targetSessions ?? 0) - a.doneSessions, 0) || b.recordedSessions - a.recordedSessions || byName;
  });
  const maxDailyCount = Math.max(1, ...data.dailyActivity.map(day => day.count));
  const weekIndex = weeks.indexOf(week);

  return <div className="weekly-dashboard">
    <header className="weekly-header">
      <div><p className="weekly-eyebrow">{week.slice(0, 4)}년 · {weekIndex + 1}주차</p><h2>주간 대시보드</h2><p className="weekly-date"><CalendarDays size={17} aria-hidden="true" />{shortDate(week)} — {shortDate(weekEnd)}<span>{week === currentWeek ? "이번 주" : "지난 주"}</span></p></div>
      <div className="weekly-controls">
        <nav className="weekly-navigation" aria-label="주차 이동">
          {weekIndex > 0 ? <ButtonLink href={href({ week: weeks[weekIndex - 1] })} variant="ghost" size="icon" aria-label="이전 주"><ChevronLeft size={18} /></ButtonLink> : <Button type="button" variant="ghost" size="icon" disabled aria-label="이전 주 없음"><ChevronLeft size={18} /></Button>}
          <ButtonLink href={href({ week: currentWeek })} variant="outline">이번 주</ButtonLink>
          {weekIndex < weeks.length - 1 ? <ButtonLink href={href({ week: weeks[weekIndex + 1] })} variant="ghost" size="icon" aria-label="다음 주"><ChevronRight size={18} /></ButtonLink> : <Button type="button" variant="ghost" size="icon" disabled aria-label="다음 주 없음"><ChevronRight size={18} /></Button>}
        </nav>
        <form method="get" className="weekly-picker"><input type="hidden" name="sort" value={sort} /><input type="hidden" name="status" value={selectedStatus} />
          <label className="sr-only" htmlFor="dashboard-week">조회 주차</label><select key={week} id="dashboard-week" name="week" defaultValue={week}>{[...weeks].reverse().map(value => <option value={value} key={value}>{value} 주차</option>)}</select><Button type="submit">조회</Button>
        </form>
        <ButtonLink href="/workouts" variant="default" className="weekly-create-action"><Plus size={16} aria-hidden="true" />인증 등록</ButtonLink>
      </div>
    </header>

    <div className="weekly-metrics" role="region" aria-label="선택 주차 요약">
      <article className="weekly-metric-card is-records"><p><Activity size={16} aria-hidden="true" />등록된 인증</p><strong>{data.totals.recordedWorkouts}<small>건</small></strong><span>{data.totals.recordedMembers}명이 운동 기록을 남겼어요</span></article>
      <article className="weekly-metric-card is-time"><p><Clock3 size={16} aria-hidden="true" />이번 주 운동 시간</p><strong>{formatMinutes(data.totals.recordedMinutes)}</strong><span>전체 등록 인증 기준</span></article>
      <article className="weekly-metric-card weekly-rate"><p><Target size={16} aria-hidden="true" />목표 달성률{hasPending && data.completionRate !== null && <em>일부 집계</em>}</p><strong className={data.completionRate === null ? "weekly-metric-text" : undefined}>{data.completionRate === null ? noRateLabel : <>{data.completionRate}<small>%</small></>}</strong><span>{data.completionRate === null ? hasPending ? "참여·목표 확인 후 계산됩니다" : "판정 가능한 회원이 없습니다" : `${completeCount}명 달성 / 판정 가능한 ${data.totals.goals}명`}</span></article>
      <article className="weekly-metric-card is-members"><p><Users size={16} aria-hidden="true" />확정 참여 회원</p><strong className={data.totals.members === 0 && data.pendingParticipationCount > 0 ? "weekly-metric-text" : undefined}>{data.totals.members === 0 && data.pendingParticipationCount > 0 ? "확인 중" : <>{data.totals.members}<small>명</small></>}</strong><span>{data.pendingParticipationCount > 0 ? `참여 정보 ${data.pendingParticipationCount}건 확인 대기` : `주간 제외 ${data.totals.excusedMembers}명 포함`}</span></article>
    </div>

    <div className="weekly-workspace">
    <section className="weekly-member-panel" aria-labelledby="weekly-members-heading">
      <div className="weekly-panel-head"><div><h3 id="weekly-members-heading">회원별 주간 현황</h3><p>목표는 확정 참여 기간 기준 · 운동 기록은 선택 주차 기준</p></div><ButtonLink href={`/weekly-exceptions?week=${week}`} variant="outline" size="sm">주간 제외 관리<ArrowRight size={14} aria-hidden="true" /></ButtonLink></div>
      <div className="weekly-table-toolbar"><nav className="weekly-status-tabs" aria-label="진행 상태 필터">{statuses.map(item => <ButtonLink key={item.key} href={href({ status: item.key })} variant={selectedStatus === item.key ? "secondary" : "outline"} size="sm" aria-current={selectedStatus === item.key ? "page" : undefined}><span>{item.label}</span><b>{item.count}</b></ButtonLink>)}</nav>
        <form method="get" className="weekly-sort"><input type="hidden" name="week" value={week} /><input type="hidden" name="status" value={selectedStatus} /><label className="sr-only" htmlFor="dashboard-sort">회원 정렬</label><select key={sort} id="dashboard-sort" name="sort" defaultValue={sort}><option value="attention">확인 필요순</option><option value="name_asc">이름순</option><option value="name_desc">이름 역순</option><option value="done_desc">인증 많은순</option><option value="target_desc">목표 높은순</option></select><Button type="submit">정렬</Button></form>
      </div>
      {rows.length > 0 ? <div className="weekly-table-scroll" role="region" aria-label="회원별 주간 현황 표" tabIndex={0}><table className="weekly-member-table"><thead><tr><th scope="col">회원</th><th scope="col">목표 진행</th><th scope="col">요일별 등록 기록</th><th scope="col">등록 인증 · 시간</th><th scope="col">상태</th></tr></thead><tbody>{rows.map(row => {
        const status = rowStatus(row);
        return <tr key={row.participation.id}>
          <th scope="row" className="weekly-member"><Link href={editLink(row)}>{row.member.name}</Link><small>{row.periodLabel}</small></th>
          <td className="weekly-goal"><MemberProgress row={row} /></td>
          <td className="weekly-days-cell"><div className="weekly-day-grid">{row.days.map((day, index) => <span key={day.date} className={`weekly-day ${day.count > 0 ? "has-activity" : ""} ${!day.inPeriod || day.date > today ? "is-inactive" : ""}`} title={`${day.date} (${weekdays[index]}) · ${!day.inPeriod ? "다른 반기" : day.count > 0 ? `운동 기록 있음 · ${formatMinutes(day.minutes)}` : day.date > today ? "예정 날짜" : "등록 기록 없음"}`} aria-label={`${day.date} ${!day.inPeriod ? "다른 반기" : day.count > 0 ? "운동 기록 있음" : day.date > today ? "예정 날짜" : "등록 기록 없음"}`}><small>{weekdays[index]}</small><b>{!day.inPeriod ? "—" : day.count > 0 ? <Check size={14} strokeWidth={3} aria-hidden="true" /> : "·"}</b></span>)}</div></td>
          <td className="weekly-recorded"><strong>{row.recordedSessions}건</strong><small>{formatMinutes(row.recordedMinutes)}</small></td>
          <td className="weekly-row-state"><span className={`weekly-state is-${status}`}>{status === "complete" && <Check size={12} aria-hidden="true" />}{row.isFirstWeekExempt ? "첫 주 면제" : statusNames[status]}</span>{status === "pending" && <ButtonLink href={editLink(row)} variant="outline" size="sm">정보 확인<ArrowRight size={12} aria-hidden="true" /></ButtonLink>}</td>
        </tr>;
      })}</tbody></table></div> : <div className="weekly-empty"><Users size={26} aria-hidden="true" /><strong>{data.displayRows.length > 0 ? "선택한 상태의 회원이 없습니다" : "이 주차에 표시할 참여 정보가 없습니다"}</strong><p>{data.displayRows.length > 0 ? "다른 상태를 선택해 회원 현황을 확인하세요." : "회원 관리에서 해당 반기의 참여 정보를 확인하세요. 등록된 인증은 아래에서 확인할 수 있습니다."}</p><ButtonLink href={data.displayRows.length > 0 ? href({ status: "all" }) : `/members?${periodQuery}`}>{data.displayRows.length > 0 ? "전체 회원 보기" : "참여 정보 확인"}<ArrowRight size={14} aria-hidden="true" /></ButtonLink></div>}
      <div className="weekly-table-foot"><span>체크 표시가 있는 요일은 운동 기록이 있는 날입니다. 목표가 미확정이면 진행률을 표시하지 않습니다.</span>{new Set(data.displayRows.map(row => row.periodLabel)).size > 1 && <span>반기 경계 주에는 회원별 목표를 반기별로 나눠 표시합니다.</span>}</div>
    </section>

    <aside className="weekly-insights" aria-label="주간 운영 요약">
      {hasPending && <section className="weekly-review-panel" aria-labelledby="weekly-review-heading">
        <div className="weekly-review-title"><CircleAlert size={18} aria-hidden="true" /><h3 id="weekly-review-heading">확인 필요</h3><strong>{data.reviewMemberCount}<small>명</small></strong></div>
        <p>참여 정보 {data.pendingParticipationCount}건 · 목표·적용 기준 {data.pendingGoalCount}건 미확정</p>
        <div className="weekly-review-action"><span>등록 인증은 표시하고<br />미확정 정보는 달성률에서 제외합니다.</span><ButtonLink href={`/members?${periodQuery}`} size="sm">회원 관리<ArrowRight size={14} aria-hidden="true" /></ButtonLink></div>
      </section>}
      <section className="weekly-activity-panel" aria-labelledby="weekly-activity-heading"><div className="weekly-panel-head"><div><h3 id="weekly-activity-heading">요일별 운동 기록</h3><p>전체 등록 인증 · 일요일부터 토요일까지</p></div><span className="weekly-total">{data.totals.recordedWorkouts}건</span></div>
        {data.totals.recordedWorkouts === 0 ? <div className="weekly-chart-empty">이 주차에 등록된 인증이 없습니다.</div> : <div className="weekly-activity-chart">{data.dailyActivity.map((day, index) => <Link href={recordsHref} key={day.date} className={`weekly-chart-day ${day.date === today ? "is-today" : ""}`} aria-label={`${day.date} ${weekdays[index]}요일 ${day.count}건, ${formatMinutes(day.minutes)}. 인증 기록 보기`}><strong>{day.count}<small>건</small></strong><div className="weekly-bar-track" aria-hidden="true"><span style={{ height: `${day.count / maxDailyCount * 100}%` }} /></div><b>{weekdays[index]}</b><small>{shortDate(day.date)}</small></Link>)}</div>}
        <div className="weekly-activity-note"><span>확정 참여 기간 내 인증 <b>{data.totals.workouts}건</b></span><span>{hasPending ? "미확정 정보 확인 후 집계가 달라질 수 있습니다." : "주간 제외·목표 미확정 여부와는 별도입니다."}</span></div>
      </section>
      <section className="weekly-recent-panel" aria-labelledby="weekly-recent-heading"><div className="weekly-panel-head"><div><h3 id="weekly-recent-heading">최근 등록된 인증</h3><p>선택 주차의 최근 등록순</p></div><ButtonLink href={recordsHref} variant="outline" size="sm">전체 보기<ArrowRight size={14} aria-hidden="true" /></ButtonLink></div>
        {data.recent.length > 0 ? <ul className="weekly-recent-list">{data.recent.map(workout => { const policy = getWorkoutPolicy(workout.exercise_type); return <li key={workout.id}><span className={`weekly-workout-icon ${workout.exercise_type === "running" ? "is-running" : ""}`}><Activity size={16} aria-hidden="true" /></span><div><strong>{workout.members?.name ?? "회원 정보 없음"}</strong><p>{policy.label} · {workout.session_no}회차{workout.duration_minutes < policy.minimumValidMinutes && <span> · 인정 시간 미달</span>}</p></div><div className="weekly-recent-meta"><strong>{formatMinutes(workout.duration_minutes)}</strong><time dateTime={workout.workout_date}>{shortDate(workout.workout_date)}</time></div></li>; })}</ul> : <div className="weekly-empty"><Activity size={26} aria-hidden="true" /><strong>등록된 인증이 없습니다</strong><ButtonLink href="/workouts" variant="default">운동 인증 등록<ArrowRight size={14} aria-hidden="true" /></ButtonLink></div>}
      </section>
    </aside>
    </div>
  </div>;
}
