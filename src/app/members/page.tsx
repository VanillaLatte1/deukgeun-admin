import { MembersManager } from "@/components/members-manager";
import { ParticipationPeriodFilter } from "@/components/participation-period-filter";
import { SupabaseRequiredPanel } from "@/components/supabase-required-panel";
import { listParticipations, listMembers } from "@/lib/data";
import { selectOperationPeriod } from "@/lib/operation-period";
import { listOperationPeriods } from "@/lib/operation-periods-server";
import { OperationPeriodEmpty } from "@/components/operation-period-empty";
import { finalFinePolicy } from "@/lib/participation";
import { isSupabaseReady } from "@/lib/supabase-server";
export const dynamic = "force-dynamic";
export default async function MembersPage({ searchParams }: { searchParams?: Promise<{ year?: string; half?: string }> }) {
  if (!isSupabaseReady()) return <SupabaseRequiredPanel showEnvGuide={false} />;
  const periods = await listOperationPeriods();
  if (!periods.length) return <OperationPeriodEmpty />;
  const period = selectOperationPeriod(periods, (await searchParams) ?? {})!;
  const [members, participations] = await Promise.all([listMembers(), listParticipations(period.year, period.half)]);
  const query = `year=${period.year}&half=${period.half}`;
  const memberRows = members.map(member => {
    const p = participations.find(p => p.member_id === member.id);
    if (!p) return { id: member.id, name: member.name, genderLabel: member.gender === "M" ? "남성" : member.gender === "F" ? "여성" : "-",
      finalGoalStatusLabel: "미설정", settlementLabel: "참여 정보 없음", targetSessionsLabel: "미설정", targetMinutesLabel: "미설정",
      createdAtLabel: "미설정", participationStatus: "선택 반기 미등록", hasParticipation: false };
    const final = finalFinePolicy(p);
    return { id: member.id, name: member.name, genderLabel: member.gender === "M" ? "남성" : member.gender === "F" ? "여성" : "-",
      finalGoalStatusLabel: p.overall_goal_achieved === null ? "미확정" : p.overall_goal_achieved ? "달성" : "미달성",
      settlementLabel: final.amount === null ? "계산 보류" : `최종 벌금 ${final.amount.toLocaleString("ko-KR")}원`,
      targetSessionsLabel: p.target_sessions === null ? "미확정" : `${p.target_sessions}회`,
      targetMinutesLabel: p.target_minutes === null ? "미확정" : `${p.target_minutes}분`,
      createdAtLabel: `${p.starts_at ?? "미확정"} ~ ${p.ends_at ?? "미확정"}`,
      participationStatus: p.status === "confirmed" ? "참여 확정" : "참여 미확정", hasParticipation: true };
  });
  return <div className="page-stack">
    <section className="panel participation-filter-panel"><ParticipationPeriodFilter periods={periods} period={period} /></section>
    <MembersManager members={memberRows} settlementPeriodLabel={period.label} periodQuery={query} />
  </div>;
}
