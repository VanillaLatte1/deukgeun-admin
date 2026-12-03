"use client";

import { Badge } from "@/components/ui/badge";

import { Plus, UsersRound } from "lucide-react";

import { MembersTable } from "@/components/members-table";
import { ButtonLink } from "@/components/ui/button";
import type { MemberRow } from "@/lib/member-table";

type MembersManagerProps = {
  members: MemberRow[];
  settlementPeriodLabel: string;
  periodQuery: string;
};

export function MembersManager({ members, settlementPeriodLabel, periodQuery }: MembersManagerProps) {
  const listPeriod = new URLSearchParams(periodQuery);
  const returnQuery = new URLSearchParams({ returnYear: listPeriod.get("year") ?? "", returnHalf: listPeriod.get("half") ?? "" }).toString();
  return (
    <>
      <section className="panel panel-highlight">
        <div className="section-head members-form-head">
          <div>
            <h2 className="title-with-icon">
              <UsersRound size={18} /> 회원 관리
            </h2>
          </div>
          <div className="members-registration-actions">
            <ButtonLink variant="default" href={`/members/new?${periodQuery}&${returnQuery}`}>
              <Plus size={16} aria-hidden="true" /> 신규 회원 등록
            </ButtonLink>
            <ButtonLink href={`/members/new?mode=participation&${periodQuery}&${returnQuery}`}>이전 명단에서 추가</ButtonLink>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="section-head table-section-head">
          <h3>회원 목록</h3>
          <Badge variant="success">{members.length}명</Badge>
        </div>
        <MembersTable members={members} settlementPeriodLabel={settlementPeriodLabel} periodQuery={periodQuery} />
      </section>
    </>
  );
}
