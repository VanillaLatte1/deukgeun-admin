"use client";

import { useRouter } from "next/navigation";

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

type MembersTableProps = {
  members: MemberRow[];
  settlementPeriodLabel: string;
  periodQuery: string;
};

export function MembersTable({ members, settlementPeriodLabel, periodQuery }: MembersTableProps) {
  const router = useRouter();

  return (
    <div className="table-scroll">
      <table className="table" aria-label="회원 목록">
        <thead>
          <tr>
            <th>이름</th>
            <th>성별</th>
            <th>최종 목표</th>
            <th>{settlementPeriodLabel} 정산</th>
            <th>주간 목표 횟수</th>
            <th>기본 운동 시간(분)</th>
            <th>참여 기간</th>
            <th>액션</th>
          </tr>
        </thead>
        <tbody>
          {members.map((member) => (
            <tr
              key={member.id}
              className="clickable-row"
              onClick={() => router.push(`/members/${member.id}/edit?${periodQuery}`)}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return;
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  router.push(`/members/${member.id}/edit?${periodQuery}`);
                }
              }}
              tabIndex={0}
              aria-label={`${member.name} 회원 정보 수정`}
            >
              <td>{member.name}<br /><small>{member.participationStatus}</small></td>
              <td>{member.genderLabel}</td>
              <td>{member.finalGoalStatusLabel}</td>
              <td>{member.settlementLabel}</td>
              <td>{member.targetSessionsLabel}</td>
              <td>{member.targetMinutesLabel}</td>
              <td>{member.createdAtLabel}</td>
              <td onClick={(event) => event.stopPropagation()}>
                <div className="row-actions">
                  <ButtonLink size="sm" href={`/members/${member.id}/edit?${periodQuery}`}>
                    {member.hasParticipation ? "수정" : "목표 설정"}
                  </ButtonLink>
                  {member.hasParticipation && <ButtonLink size="sm" href={`/penalty-documents?member=${member.id}&${periodQuery}`}>
                    문서 출력
                  </ButtonLink>}
                </div>
              </td>
            </tr>
          ))}
          {members.length === 0 ? (
            <tr>
              <td colSpan={8} className="table-empty-cell">등록된 회원이 없습니다.</td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
