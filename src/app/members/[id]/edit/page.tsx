import { ButtonLink } from "@/components/ui/button";
import { notFound } from "next/navigation";
import { updateMemberAction } from "@/app/members/actions";
import { MemberDetailForm } from "@/components/member-detail-form";
import { MemberFormGuard } from "@/components/member-form-guard";
import { SupabaseRequiredPanel } from "@/components/supabase-required-panel";
import { listParticipations, getMemberById } from "@/lib/data";
import { selectOperationPeriod } from "@/lib/operation-period";
import { listOperationPeriods } from "@/lib/operation-periods-server";
import { OperationPeriodEmpty } from "@/components/operation-period-empty";
import { isSupabaseReady } from "@/lib/supabase-server";
import { todayYmd } from "@/lib/calendar";
export const dynamic = "force-dynamic";
export default async function EditMemberPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams?: Promise<{ year?: string; half?: string; setup?: string }> }) {
  if (!isSupabaseReady()) return <SupabaseRequiredPanel showEnvGuide={false} />;
  const { id } = await params;
  const query = await searchParams ?? {};
  const periods = await listOperationPeriods();
  if (!periods.length) return <OperationPeriodEmpty />;
  const period = selectOperationPeriod(periods, query)!;
  const [member, participations] = await Promise.all([getMemberById(id), listParticipations(undefined, undefined, id)]);
  if (!member) notFound();
  const participation = participations.find(p => p.year === period.year && p.half === period.half);
  const participationHistory = participations.map(({member_id, year, half, status, starts_at, ends_at}) => ({member_id, year, half, status, starts_at, ends_at}));
  return <MemberFormGuard><div className="page-stack form-page">
    <section className="panel panel-highlight">
      <div className="section-head members-form-head member-detail-header">
        <h2>{member.name} · {period.label}</h2>
        <ButtonLink href={`/members?year=${period.year}&half=${period.half}`}>회원 목록</ButtonLink>
      </div>
    </section>
    <section className="panel member-detail-panel">
      <MemberDetailForm periods={periods} key={`${id}-${period.year}-${period.half}`} action={updateMemberAction} submitLabel="회원 정보·목표 저장" settlementPeriod={period} member={member} participation={participation} participationHistory={participationHistory} today={todayYmd()} />
    </section>
  </div></MemberFormGuard>;
}
