import Link from "next/link";
import { Activity, ArrowRight, Check, CircleAlert, Clock3, Medal, Target, Users } from "lucide-react";

import { SupabaseRequiredPanel } from "@/components/supabase-required-panel";
import { ButtonLink } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { HelpTooltip } from "@/components/help-tooltip";
import { todayYmd } from "@/lib/calendar";
import { getCurrentWeekStart, getDashboardData, type DashboardMemberRow } from "@/lib/data";
import { getProgressStatus, type ProgressStatus } from "@/lib/progress";
import { isSupabaseReady } from "@/lib/supabase-server";
import { getWorkoutPolicy } from "@/lib/workout-policy";
import { listOperationPeriods } from "@/lib/operation-periods-server";
import { selectOperationWeek, type OperationWeekParams } from "@/lib/operation-week";
import { OperationPeriodEmpty } from "@/components/operation-period-empty";
import { DashboardWeekNavigation } from "@/components/dashboard-week-navigation";
import { GoalStreakMembers } from "@/components/goal-streak-members";
import { SortableTableHeader } from "@/components/sortable-table-header";
import { nextTableSort } from "@/lib/table-sort";
import { parseDashboardSort, sortDashboardRows, type DashboardSortField, type DashboardSortKey } from "@/lib/dashboard-sort";

type StatusFilter = "all" | Exclude<ProgressStatus, "pending">;
type HomeProps = { searchParams?: Promise<OperationWeekParams & { sort?: string | string[]; status?: string | string[] }> };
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
  const today = todayYmd();
  const periods = await listOperationPeriods();
  const selection = selectOperationWeek(periods, params, today);
  if (!selection) return <OperationPeriodEmpty />;
  const { period, weeks } = selection;
  const selectedWeek = selection.selectedWeek.weekStart > currentWeek && period.startsAt <= today
    ? selectOperationWeek(periods, { year: String(period.year), half: period.half }, today)!.selectedWeek
    : selection.selectedWeek;
  const week = selectedWeek.weekStart;
  const sortRaw = first(params.sort);
  const sortState = parseDashboardSort(sortRaw) ?? { key: "name" as const, direction: "asc" as const };
  const sort: DashboardSortKey = `${sortState.key}_${sortState.direction}`;
  const statusRaw = first(params.status);
  const selectedStatus: StatusFilter = ["complete", "in_progress", "excused"].includes(statusRaw) ? statusRaw as StatusFilter : "all";
  const data = await getDashboardData(week, period);
  const href = (changes: { week?: string; sort?: DashboardSortKey; status?: StatusFilter } = {}) => `/?year=${period.year}&half=${period.half}&week=${changes.week ?? week}&sort=${changes.sort ?? sort}&status=${changes.status ?? selectedStatus}`;
  const sortHeader = (columns: {key: DashboardSortField; label: string}[], label?: string) => <SortableTableHeader sort={sortState} label={label} columns={columns.map(column => {
    const next = nextTableSort(sortState, column.key);
    return {...column, href: href({sort: `${next.key}_${next.direction}`})};
  })} />;
  const periodQuery = `year=${period.year}&half=${period.half}`;
  const recordsHref = `/workout-records?${periodQuery}&week=${week}`;
  const completeCount = data.memberProgress.filter(item => item.status === "complete").length;
  const hasPending = data.pendingParticipationCount > 0 || data.pendingGoalCount > 0;
  const noRateLabel = hasPending ? "집계 대기" : "대상 없음";
  const statuses: { key: StatusFilter; label: string; count: number }[] = [
    { key: "all", label: "전체", count: data.displayRows.length },
    ...(["in_progress", "complete", "excused"] as const).map(key => ({ key, label: statusNames[key], count: data.displayRows.filter(row => rowStatus(row) === key).length })),
  ];
  const rows = sortDashboardRows(data.displayRows.filter(row => selectedStatus === "all" || rowStatus(row) === selectedStatus), sortState);
  const maxDailyCount = Math.max(1, ...data.dailyActivity.map(day => day.count));

  return <div className="weekly-dashboard">
    <DashboardWeekNavigation period={period} periods={periods} weeks={weeks} selectedWeek={selectedWeek}
      currentWeek={currentWeek} sort={sort} status={selectedStatus} />

    <div className="weekly-metrics" role="region" aria-label="선택 주차 요약">
      <article className="weekly-metric-card is-records"><p><Activity size={16} aria-hidden="true" />등록된 인증</p><strong>{data.totals.recordedWorkouts}<small>건</small></strong><span>{data.totals.recordedMembers > 0 ? `${data.totals.recordedMembers}명이 운동 기록을 남겼어요` : "아직 등록된 운동 기록이 없어요"}</span></article>
      <article className="weekly-metric-card is-time"><p><Clock3 size={16} aria-hidden="true" />이번 주 운동 시간</p><strong>{formatMinutes(data.totals.recordedMinutes)}</strong><span>{data.totals.recordedWorkouts > 0 ? "등록된 기록의 운동 시간을 모두 더했어요" : "운동 기록이 등록되면 시간을 모아 보여드려요"}</span></article>
      <article className="weekly-metric-card weekly-rate"><p><Target size={16} aria-hidden="true" />목표 달성률<HelpTooltip label="목표 달성률">목표·참여 정보가 미확정인 회원은 달성률 계산에서 제외됩니다.</HelpTooltip>{hasPending && data.completionRate !== null && <Badge variant="warning" size="sm">일부 집계</Badge>}</p><strong className={data.completionRate === null ? "weekly-metric-text" : undefined}>{data.completionRate === null ? noRateLabel : <>{data.completionRate}<small>%</small></>}</strong><span>{data.completionRate === null ? hasPending ? "참여 정보와 목표를 확인하면 계산할 수 있어요" : "이 주에는 목표를 판정할 회원이 없어요" : `${hasPending ? "확인된 " : ""}${data.totals.goals}명 중 ${completeCount}명이 목표를 달성했어요`}</span></article>
      <article className="weekly-metric-card is-streak"><p><Medal size={16} aria-hidden="true" />연속 목표 달성 회원<HelpTooltip label="연속 목표 달성 회원">{`선택한 주를 포함한 최근 ${data.goalStreak.weeks}주를 같은 반기에서 모두 달성한 회원입니다. 주간 제외·참여 주차 면제·미확정·미달성 주가 있으면 연속 달성에 포함하지 않습니다.`}</HelpTooltip></p><strong><GoalStreakMembers key={`${periodQuery}-${week}`} members={data.goalStreak.members} weeks={data.goalStreak.weeks} periodQuery={periodQuery} /></strong><span>{data.goalStreak.memberCount > 0 ? `${data.goalStreak.weeks}주 연속으로 목표를 지키고 있어요` : `아직 ${data.goalStreak.weeks}주 연속 달성한 회원은 없어요`}</span></article>
    </div>

    <div className="weekly-workspace">
    <section className="weekly-member-panel" aria-labelledby="weekly-members-heading">
      <div className="weekly-panel-head"><div><h3 id="weekly-members-heading">회원별 주간 현황</h3><p>목표는 확정 참여 기간 기준 · 운동 기록은 선택 주차 기준</p></div><ButtonLink href={`/weekly-exceptions?${periodQuery}&week=${week}`} variant="outline" size="sm">주간 제외 관리<ArrowRight size={14} aria-hidden="true" /></ButtonLink></div>
      <div className="weekly-table-toolbar"><nav className="weekly-status-tabs" aria-label="진행 상태 필터">{statuses.map(item => <ButtonLink key={item.key} href={href({ status: item.key })} variant={selectedStatus === item.key ? "secondary" : "outline"} size="sm" aria-current={selectedStatus === item.key ? "page" : undefined}><span>{item.label}</span><Badge size="sm">{item.count}</Badge></ButtonLink>)}</nav>
      </div>
      {rows.length > 0 ? <div className="weekly-table-scroll" role="region" aria-label="회원별 주간 현황 표" tabIndex={0}><table className="weekly-member-table"><thead><tr>
        {sortHeader([{key: "name", label: "회원"}])}
        <th scope="col"><span className="heading-with-help">목표 진행<HelpTooltip label="목표 진행">목표가 미확정이면 진행률을 표시하지 않습니다.</HelpTooltip></span></th>
        <th scope="col"><span className="heading-with-help">요일별 등록 기록<HelpTooltip label="요일별 등록 기록">체크 표시는 해당 날짜에 운동 기록이 있다는 뜻입니다.</HelpTooltip></span></th>
        <th scope="col">등록 인증 · 시간</th>
        {sortHeader([{key: "status", label: "상태"}])}
      </tr></thead><tbody>{rows.map(row => {
        const status = rowStatus(row);
        return <tr key={row.participation.id}>
          <th scope="row" className="weekly-member"><Link href={editLink(row)}>{row.member.name}</Link><small>{row.periodLabel}</small></th>
          <td className="weekly-goal"><MemberProgress row={row} /></td>
          <td className="weekly-days-cell"><div className="weekly-day-grid">{row.days.map((day, index) => <span key={day.date} className={`weekly-day ${day.count > 0 ? "has-activity" : ""} ${!day.inPeriod || day.date > today ? "is-inactive" : ""}`} title={`${day.date} (${weekdays[index]}) · ${!day.inPeriod ? "다른 반기" : day.count > 0 ? `운동 기록 있음 · ${formatMinutes(day.minutes)}` : day.date > today ? "예정 날짜" : "등록 기록 없음"}`} aria-label={`${day.date} ${!day.inPeriod ? "다른 반기" : day.count > 0 ? "운동 기록 있음" : day.date > today ? "예정 날짜" : "등록 기록 없음"}`}><small>{weekdays[index]}</small><b>{!day.inPeriod ? "—" : day.count > 0 ? <Check size={14} strokeWidth={3} aria-hidden="true" /> : "·"}</b></span>)}</div></td>
          <td className="weekly-recorded"><strong>{row.recordedSessions}건</strong><small>{formatMinutes(row.recordedMinutes)}</small></td>
          <td className="weekly-row-state"><Badge variant={status === "complete" ? "success" : status === "pending" ? "warning" : status === "in_progress" ? "info" : "neutral"}>{status === "complete" && <Check size={12} aria-hidden="true" />}{row.isFirstWeekExempt ? "참여 주차 면제" : statusNames[status]}</Badge>{status === "pending" && <ButtonLink href={editLink(row)} variant="outline" size="sm">정보 확인<ArrowRight size={12} aria-hidden="true" /></ButtonLink>}</td>
        </tr>;
      })}</tbody></table></div> : <div className="weekly-empty"><Users size={26} aria-hidden="true" /><strong>{data.displayRows.length > 0 ? "선택한 상태의 회원이 없습니다" : "이 주차에 표시할 참여 정보가 없습니다"}</strong><p>{data.displayRows.length > 0 ? "다른 상태를 선택해 회원 현황을 확인하세요." : "회원 관리에서 해당 반기의 참여 정보를 확인하세요. 등록된 인증은 아래에서 확인할 수 있습니다."}</p><ButtonLink href={data.displayRows.length > 0 ? href({ status: "all" }) : `/members?${periodQuery}`}>{data.displayRows.length > 0 ? "전체 회원 보기" : "참여 정보 확인"}<ArrowRight size={14} aria-hidden="true" /></ButtonLink></div>}
      {new Set(data.displayRows.map(row => row.periodLabel)).size > 1 && <div className="weekly-table-foot">반기 경계 주에는 회원별 목표를 반기별로 나눠 표시합니다.</div>}
    </section>

    <aside className="weekly-insights" aria-label="주간 운영 요약">
      {hasPending && <section className="weekly-review-panel" aria-labelledby="weekly-review-heading">
        <div className="weekly-review-title"><CircleAlert size={18} aria-hidden="true" /><h3 id="weekly-review-heading">확인 필요</h3><strong>{data.reviewMemberCount}<small>명</small></strong></div>
        <p>참여 정보 {data.pendingParticipationCount}건 · 목표·적용 기준 {data.pendingGoalCount}건 미확정</p>
        <div className="weekly-review-action"><ButtonLink href={`/members?${periodQuery}`} size="sm">회원 관리<ArrowRight size={14} aria-hidden="true" /></ButtonLink></div>
      </section>}
      <section className="weekly-activity-panel" aria-labelledby="weekly-activity-heading"><div className="weekly-panel-head"><div><h3 id="weekly-activity-heading" className="heading-with-help">요일별 운동 기록<HelpTooltip label="요일별 운동 기록">등록된 인증 건수이며, 주간 제외·목표 미확정 여부와 별도로 집계합니다.</HelpTooltip></h3><p>선택 반기 등록 인증 · 일요일부터 토요일까지</p></div><span className="weekly-total">{data.totals.recordedWorkouts}건</span></div>
        {data.totals.recordedWorkouts === 0 ? <div className="weekly-chart-empty">이 주차에 등록된 인증이 없습니다.</div> : <div className="weekly-activity-chart">{data.dailyActivity.map((day, index) => <Link href={recordsHref} key={day.date} className={`weekly-chart-day ${day.date === today ? "is-today" : ""}`} aria-label={`${day.date} ${weekdays[index]}요일 ${day.count}건, ${formatMinutes(day.minutes)}. 인증 기록 보기`}><strong>{day.count}<small>건</small></strong><div className="weekly-bar-track" aria-hidden="true"><span style={{ height: `${day.count / maxDailyCount * 100}%` }} /></div>{day.date === today ? <Badge variant="success" size="sm">{weekdays[index]}</Badge> : <b>{weekdays[index]}</b>}<small>{shortDate(day.date)}</small></Link>)}</div>}
        <div className="weekly-activity-note"><span>확정 참여 기간 내 인증 <b>{data.totals.workouts}건</b></span>{hasPending && <span>미확정 정보 확인 후 집계가 달라질 수 있습니다.</span>}</div>
      </section>
      <section className="weekly-recent-panel" aria-labelledby="weekly-recent-heading"><div className="weekly-panel-head"><div><h3 id="weekly-recent-heading">최근 등록된 인증</h3><p>선택 주차의 최근 등록순</p></div><ButtonLink href={recordsHref} variant="outline" size="sm">전체 보기<ArrowRight size={14} aria-hidden="true" /></ButtonLink></div>
        {data.recent.length > 0 ? <ul className="weekly-recent-list">{data.recent.map(workout => { const policy = getWorkoutPolicy(workout.exercise_type); return <li key={workout.id}><span className={`weekly-workout-icon ${workout.exercise_type === "running" ? "is-running" : ""}`}><Activity size={16} aria-hidden="true" /></span><div><strong>{workout.members?.name ?? "회원 정보 없음"}</strong><p>{policy.label} · {workout.session_no}회차{workout.duration_minutes < policy.minimumValidMinutes && <span> · 인정 시간 미달</span>}</p></div><div className="weekly-recent-meta"><strong>{formatMinutes(workout.duration_minutes)}</strong><time dateTime={workout.workout_date}>{shortDate(workout.workout_date)}</time></div></li>; })}</ul> : <div className="weekly-empty"><Activity size={26} aria-hidden="true" /><strong>등록된 인증이 없습니다</strong><ButtonLink href="/workouts" variant="default">운동 인증 등록<ArrowRight size={14} aria-hidden="true" /></ButtonLink></div>}
      </section>
    </aside>
    </div>
  </div>;
}
