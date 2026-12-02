"use client";

import { Plus, UsersRound } from "lucide-react";

import { MembersTable } from "@/components/members-table";
import { ButtonLink } from "@/components/ui/button";

type MemberRow = {
  id: string;
  name: string;
  genderLabel: string;
  finalGoalStatusLabel: string;
  settlementLabel: string;
  targetSessionsLabel: string;
  targetMinutesLabel: string;
  createdAtLabel: string;
  participationStatus: string;
  hasParticipation: boolean;
};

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
            <p className="member-page-subcopy">회원의 기본 정보와 주간 목표, 정산 상태를 확인하세요.</p>
          </div>
          <div className="members-registration-actions">
            <ButtonLink variant="default" href={`/members/new?${returnQuery}`}>
              <Plus size={16} aria-hidden="true" /> 신규 회원 등록
            </ButtonLink>
            <ButtonLink href={`/members/new?mode=participation&${returnQuery}`}>이전 명단에서 추가</ButtonLink>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="section-head table-section-head">
          <div>
            <h3>회원 목록</h3>
            <p className="weekly-exceptions-subcopy">{settlementPeriodLabel} 기준입니다. 회원을 선택하면 정보와 목표를 수정할 수 있습니다.</p>
          </div>
          <span className="result-count">{members.length}명</span>
        </div>
        <MembersTable members={members} settlementPeriodLabel={settlementPeriodLabel} periodQuery={periodQuery} />
      </section>
    </>
  );
}
