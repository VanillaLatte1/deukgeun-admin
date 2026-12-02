"use client";
import { Button, ButtonLink } from "@/components/ui/button";

export default function DataError({ reset }: { reset: () => void }) {
  return <section className="panel data-error">
    <h2>자료를 불러오지 못했습니다</h2>
    <p>잠시 후 다시 시도해주세요.</p>
    <div className="data-error-actions">
      <Button onClick={reset}>다시 조회</Button>
      <ButtonLink href="/workout-records">기존 운동 기록 조회</ButtonLink>
    </div>
  </section>;
}
