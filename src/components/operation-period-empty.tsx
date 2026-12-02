import { ButtonLink } from "@/components/ui/button";

export function OperationPeriodEmpty() {
  return <section className="panel"><div className="section-head"><div><h2>운영 기간을 먼저 등록해 주세요</h2>
    <p>회원 등록과 목표 집계에 사용할 이름·시작일·종료일을 설정합니다.</p></div>
    <ButtonLink href="/operation-periods">운영 기간 관리</ButtonLink></div></section>;
}
