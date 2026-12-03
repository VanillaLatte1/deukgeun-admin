import { FileText, Landmark, Receipt, Target } from "lucide-react";
import Image from "next/image";

import { PenaltyDocumentFilterForm } from "@/components/penalty-document-filter-form";
import { getSelectedPenaltyDocumentData, WEEKLY_SHORTFALL_FINE_AMOUNT } from "@/lib/data";
import { OperationPeriodEmpty } from "@/components/operation-period-empty";

type PenaltyDocumentsPageProps = {
  searchParams?: Promise<{
    year?: string | string[];
    half?: string | string[];
    member?: string | string[];
  }>;
};

const FIXED_DEPOSIT_ACCOUNT = "3333349503041 카카오뱅크 모임통장";

function formatCurrency(amount: number | null) {
  if (amount === null) return "계산 보류";
  return `${amount.toLocaleString("ko-KR")}원`;
}

function formatRate(rate: number | null) {
  if (rate === null) return "미확정";
  return `${Math.round(rate * 100)}%`;
}

function toSingleValue(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

function formatIssueDate(date: Date) {
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, "0")}.${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

function formatWeekStarts(weekStarts: string[]) {
  return weekStarts.length > 0 ? weekStarts.join(", ") : "없음";
}

export default async function PenaltyDocumentsPage({
  searchParams,
}: PenaltyDocumentsPageProps) {
  const currentDate = new Date();
  const resolvedSearchParams = (await searchParams) ?? {};
  const data = await getSelectedPenaltyDocumentData(
    resolvedSearchParams,
    toSingleValue(resolvedSearchParams.member),
  );
  if (!data) return <OperationPeriodEmpty />;
  const { periods, period, members, selectedSummary } = data;
  const selectedYear = period.year;
  const selectedHalf = period.half;
  const selectedAccount = FIXED_DEPOSIT_ACCOUNT;

  return (
    <div className="page-stack penalty-documents-page">
      <section className="penalty-hero print-hidden">
        <div>
          <h2>벌금 문서 출력</h2>
        </div>
      </section>

      <section className="panel print-hidden filter-panel">
        <div className="section-head">
          <div>
            <h3>문서 설정</h3>
          </div>
        </div>

        <PenaltyDocumentFilterForm
          periods={periods}
          selectedYear={selectedYear}
          selectedHalf={selectedHalf}
          members={members.map((member) => ({
            id: member.id,
            name: member.name,
          }))}
          selectedMemberId={selectedSummary?.member.id ?? ""}
          selectedAccount={selectedAccount}
        />
      </section>

      {selectedSummary ? (
        <section className="penalty-document-shell">
          <article className="penalty-document">
            <div className="penalty-watermark" aria-hidden="true">
              <Image src="/logo.png" alt="" width={540} height={270} />
            </div>

            <header className="penalty-document-head">
              <div className="penalty-doc-mark">
                <FileText size={18} />
                {selectedSummary.totalFineAmount === null ? "정산 검토 · 계산 보류" : selectedSummary.finalFineAmount === null ? "누적 벌금 내역" : "벌금 고지서"}
              </div>
              <h1>{selectedSummary.member.name} 회원 벌금 정산 문서</h1>
              <p>
                {period.label}의 종료된 주차를 기준으로 작성한 벌금 내역입니다.
              </p>
            </header>

            <div className="penalty-meta-grid">
              <div className="penalty-meta-item">
                <span>문서 발행일</span>
                <strong>{formatIssueDate(currentDate)}</strong>
              </div>
              <div className="penalty-meta-item penalty-meta-item-wide">
                <span>기간</span>
                <strong>
                  {period.startsAt} ~ {period.endsAt}
                </strong>
              </div>
            </div>

            {selectedSummary.totalFineAmount === null && <div className="member-form-notice" role="status"><strong>계산 보류</strong><span>{selectedSummary.pendingReasons.join(" / ")}</span></div>}
            <div className="penalty-summary-grid">
              <div className="penalty-summary-card">
                <span>
                  <Target size={16} /> 목표 횟수
                </span>
                <strong>
                  주 {selectedSummary.weeklyTargetSessions ?? "미확정"}회 / 총 {selectedSummary.targetSessionsTotal ?? "계산 보류"}회
                </strong>
              </div>
              <div className="penalty-summary-card">
                <span>
                  <Receipt size={16} /> 미달성 주간
                </span>
                <strong>{selectedSummary.shortfallWeeks === null ? "계산 보류" : `${selectedSummary.shortfallWeeks}주`}</strong>
              </div>
              <div className="penalty-summary-card">
                <span>
                  <Landmark size={16} /> 현재 누적 벌금
                </span>
                <strong>{formatCurrency(selectedSummary.totalFineAmount)}</strong>
              </div>
            </div>

            <section className="penalty-facts-grid">
              <article className="penalty-fact-card">
                <span>운동 인증 횟수</span>
                <strong>{selectedSummary.completedSessionsTotal}회</strong>
              </article>
              <article className="penalty-fact-card">
                <span>주간 제외 처리 주수</span>
                <strong>{selectedSummary.excusedWeeks}주</strong>
              </article>
            </section>

            {selectedSummary.firstWeekExemptWeeks > 0 && <p className="penalty-table-note">도중 참여 주차 면제: {formatWeekStarts(selectedSummary.firstWeekExemptStarts)} 시작 주차 · 운동 기록은 유지하며 목표 횟수와 주간 벌금에서 제외합니다.</p>}

            <table className="penalty-table">
              <tbody>
                <tr>
                  <th>목표 횟수</th>
                  <td>
                    주간 목표 {selectedSummary.weeklyTargetSessions ?? "미확정"}회 / 누적 목표 총{" "}
                    {selectedSummary.targetSessionsTotal ?? "계산 보류"}회
                  </td>
                </tr>
                <tr>
                  <th>미달성 주간</th>
                  <td>
                    총 {selectedSummary.shortfallWeeks === null ? "계산 보류" : `${selectedSummary.shortfallWeeks}주`}
                    <span className="penalty-table-note">
                      확인된 미달성 주차: {formatWeekStarts(selectedSummary.shortfallWeekStarts)}
                    </span>
                    <span className="penalty-table-note">
                      주간 벌금 {formatCurrency(WEEKLY_SHORTFALL_FINE_AMOUNT)} x {selectedSummary.shortfallWeeks === null ? "계산 보류" : `${selectedSummary.shortfallWeeks}주`} ={" "}
                      {formatCurrency(selectedSummary.weeklyFineAmount)}
                    </span>
                  </td>
                </tr>
                <tr>
                  <th>현재 누적 벌금</th>
                  <td>{formatCurrency(selectedSummary.totalFineAmount)}</td>
                </tr>
                <tr>
                  <th>최종 목표 달성 여부</th>
                  <td>
                    {selectedSummary.finalGoalAchieved === null ? "미확정" : selectedSummary.finalGoalAchieved ? "달성" : "미달성"}
                    <span className="penalty-table-note">
                      {selectedSummary.finalFineAmount === null
                        ? "최종 목표 벌금 미확정 · 누적 금액에 미반영"
                        : selectedSummary.finalGoalAchieved
                          ? "최종 목표 벌금 0원 · 추가 없음"
                          : <>본인 설정 벌금 {formatCurrency(selectedSummary.penaltyAmount)} x {formatRate(selectedSummary.finalFineRate)} = {formatCurrency(selectedSummary.finalFineAmount)} 추가</>}
                    </span>
                    <span className="penalty-table-note">
                      정산 기준: {selectedSummary.finalFineReason}
                    </span>
                    {selectedSummary.hasJuneGoalProof ? (
                      <span className="penalty-table-note">
                        개인 목표 인증일:{" "}
                        {selectedSummary.juneGoalProofDate ?? "날짜 미기입"}
                      </span>
                    ) : null}
                  </td>
                </tr>
                <tr>
                  <th>입금 계좌</th>
                  <td>{selectedAccount}</td>
                </tr>
              </tbody>
            </table>

            <p className="penalty-notice-line">
              {selectedSummary.totalFineAmount === null
                ? "미확정 항목 확인 전에는 납부 금액을 확정하지 않습니다."
                : selectedSummary.finalFineAmount === null
                  ? "최종 목표 판정과 정산 정보가 입력되면 최종 목표 벌금이 누적 금액에 반영됩니다."
                  : "득근둑근 운영 지침 및 모임 기준에 따라 반기 벌금을 고지합니다."}
            </p>

            <section className="penalty-signoff">
              <div className="penalty-signoff-title">
                <strong>득근둑근</strong>
                <span>운영진</span>
              </div>
              <Image className="penalty-stamp" src="/sign.png" alt="득근둑근 운영진 직인" width={96} height={96} />
            </section>
          </article>
        </section>
      ) : (
        <section className="panel">
          <div className="weekly-exceptions-empty">
            <p className="weekly-exceptions-subcopy">출력할 회원 데이터가 없습니다.</p>
          </div>
        </section>
      )}
    </div>
  );
}
