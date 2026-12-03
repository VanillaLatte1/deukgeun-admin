import { randomUUID } from "node:crypto";
import { ButtonLink } from "@/components/ui/button";
import { createMemberAction, addExistingMembersAction } from "@/app/members/actions";
import { MemberDetailForm } from "@/components/member-detail-form";
import { MemberParticipationTransfer } from "@/components/member-participation-transfer";
import { MemberFormGuard } from "@/components/member-form-guard";
import { SupabaseRequiredPanel } from "@/components/supabase-required-panel";
import { selectOperationPeriod } from "@/lib/operation-period";
import { listOperationPeriods } from "@/lib/operation-periods-server";
import { OperationPeriodEmpty } from "@/components/operation-period-empty";
import { listMembers, listParticipations } from "@/lib/data";
import { isSupabaseReady } from "@/lib/supabase-server";
export const dynamic = "force-dynamic";
export default async function NewMemberPage({ searchParams }: { searchParams?: Promise<{ year?: string; half?: string; mode?: string; returnYear?: string; returnHalf?: string }> }) {
  if (!isSupabaseReady()) return <SupabaseRequiredPanel showEnvGuide={false} />;
  const params = await searchParams ?? {};
  const periods = await listOperationPeriods();
  if (!periods.length) return <OperationPeriodEmpty />;
  const period = selectOperationPeriod(periods, params.year || params.half ? params : { year: params.returnYear, half: params.returnHalf })!;
  const returnPeriod = params.returnYear || params.returnHalf ? selectOperationPeriod(periods, { year: params.returnYear, half: params.returnHalf })! : period;
  const join = params.mode === "participation";
  const [members, participations] = join ? await Promise.all([listMembers(), listParticipations()]) : [[], []];
  return <MemberFormGuard><div className="page-stack form-page">
    <section className="panel panel-highlight">
      <div className="section-head members-form-head member-detail-header">
        <h2>{join ? "이전 명단에서 회원 추가" : "신규 회원 등록"}</h2>
        <ButtonLink href={`/members?year=${returnPeriod.year}&half=${returnPeriod.half}`}>회원 목록</ButtonLink>
      </div>
    </section>
    <section className="panel member-detail-panel">
      {join ? <MemberParticipationTransfer periods={periods} key={`${period.year}-${period.half}`} action={addExistingMembersAction} period={period}
        members={members.map(({ id, name }) => ({ id, name }))}
        sources={participations.map(({ id, member_id, year, half, target_sessions, target_minutes }) => ({ id, member_id, year, half, target_sessions, target_minutes }))} /> :
        <MemberDetailForm periods={periods} key={`${period.year}-${period.half}`} action={createMemberAction} submitLabel="회원 등록" settlementPeriod={period} registrationId={randomUUID()} />}
    </section>
  </div></MemberFormGuard>;
}
