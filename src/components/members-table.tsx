"use client";

import { useRouter } from "next/navigation";

import { ButtonLink } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SortableTableHeader } from "@/components/sortable-table-header";
import { useTableSort } from "@/components/use-table-sort";
import { memberSortAccessors, type MemberRow } from "@/lib/member-table";

type MembersTableProps = {
  members: MemberRow[];
  settlementPeriodLabel: string;
  periodQuery: string;
};

export function MembersTable({ members, settlementPeriodLabel, periodQuery }: MembersTableProps) {
  const router = useRouter();
  const {sort, sortedRows, toggleSort} = useTableSort(members, memberSortAccessors);

  return (
    <div className="table-scroll">
      <table className="table" aria-label="회원 목록">
        <thead>
          <tr>
            <SortableTableHeader sort={sort} onSort={toggleSort} columns={[{key: "name", label: "이름"}]} />
            <SortableTableHeader sort={sort} onSort={toggleSort} columns={[{key: "gender", label: "성별"}]} />
            <th scope="col">개인 목표</th>
            <th scope="col">{settlementPeriodLabel} 정산</th>
            <SortableTableHeader sort={sort} onSort={toggleSort} columns={[{key: "targetSessions", label: "주간 목표 횟수"}]} />
            <SortableTableHeader sort={sort} onSort={toggleSort} columns={[{key: "targetMinutes", label: "기본 운동 시간(분)"}]} />
            <th scope="col">참여 기간</th>
            <th scope="col">액션</th>
          </tr>
        </thead>
        <tbody>
          {sortedRows.map((member) => (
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
              <td>{member.name}</td>
              <td>{member.genderLabel}</td>
              <td><div className="member-cell-inline"><div className="member-personal-goal-summary">{member.personalGoalLabels?.length ? member.personalGoalLabels.map((label, index) => <span key={index}>{label}</span>) : <span>목표 미등록</span>}</div><Badge>최종 판정: {member.finalGoalStatusLabel}</Badge></div></td>
              <td>{member.settlementLabel}<br /><Badge className="member-settlement-note">{member.finalFineLabel}</Badge></td>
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
