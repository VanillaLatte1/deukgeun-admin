import { MembersManager } from "@/components/members-manager";
import { ParticipationPeriodFilter } from "@/components/participation-period-filter";
import { SupabaseRequiredPanel } from "@/components/supabase-required-panel";
import { getPenaltyDocumentData } from "@/lib/data";
import { selectOperationPeriod } from "@/lib/operation-period";
import { listOperationPeriods } from "@/lib/operation-periods-server";
import { OperationPeriodEmpty } from "@/components/operation-period-empty";
import { formatPersonalGoals } from "@/lib/personal-goals";
import { isSupabaseReady } from "@/lib/supabase-server";
export const dynamic = "force-dynamic";
export default async function MembersPage({ searchParams }: { searchParams?: Promise<{ year?: string; half?: string }> }) {
  if (!isSupabaseReady()) return <SupabaseRequiredPanel showEnvGuide={false} />;
  const periods = await listOperationPeriods();
  if (!periods.length) return <OperationPeriodEmpty />;
  const period = selectOperationPeriod(periods, (await searchParams) ?? {})!;
  const { summaries } = await getPenaltyDocumentData(period.year, period.half);
  const query = `year=${period.year}&half=${period.half}`;
  const memberRows = summaries.map(summary => {
    const { member, participation: p } = summary;
    return { id: member.id, name: member.name, genderLabel: member.gender === "M" ? "남성" : member.gender === "F" ? "여성" : "-",
      finalGoalStatusLabel: p.overall_goal_achieved === null ? "미확정" : p.overall_goal_achieved ? "달성" : "미달성",
      personalGoalLabels: formatPersonalGoals(p.personal_goals, p.legacy_final_goal),
      settlementLabel: summary.totalFineAmount === null ? "계산 보류" : `${summary.totalFineAmount.toLocaleString("ko-KR")}원`,
      finalFineLabel: summary.finalFineAmount === null ? "최종 목표 벌금 미확정" : `최종 목표 벌금 ${summary.finalFineAmount.toLocaleString("ko-KR")}원`,
      targetSessionsLabel: p.target_sessions === null ? "미확정" : `${p.target_sessions}회`,
      targetMinutesLabel: p.target_minutes === null ? "미확정" : `${p.target_minutes}분`,
      targetSessions: p.target_sessions, targetMinutes: p.target_minutes,
      createdAtLabel: `${p.starts_at ?? "미확정"} ~ ${p.ends_at ?? "미확정"}`,
      hasParticipation: true };
  });
  return <div className="page-stack">
    <section className="panel participation-filter-panel"><ParticipationPeriodFilter periods={periods} period={period} /></section>
    <MembersManager members={memberRows} settlementPeriodLabel={period.label} periodQuery={query} />
  </div>;
}
