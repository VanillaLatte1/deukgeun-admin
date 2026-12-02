export default function Loading() {
  return <section className="panel route-loading" role="status" aria-live="polite">
    <span className="sr-only">화면을 불러오는 중입니다</span>
    <div className="route-loading-placeholder" aria-hidden="true"><div /><div /><div /></div>
  </section>;
}
