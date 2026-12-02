"use client";

import { useEffect, useMemo, useState } from "react";
import type { WorkoutWeekData } from "@/lib/data";

export function useWorkoutWeek(weekStart: string, initialData: WorkoutWeekData) {
  const [attempt, setAttempt] = useState(0);
  // A new request identity also invalidates results when returning to a previous
  // week or when router.refresh supplies updated server data after a save.
  const request = useMemo(() => ({ weekStart, initialData, attempt }), [weekStart, initialData, attempt]);
  const [result, setResult] = useState<{ request: typeof request; data?: WorkoutWeekData; error?: string }>();

  useEffect(() => {
    if (!weekStart || weekStart === initialData.weekStart) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/workouts/week?week=${encodeURIComponent(weekStart)}`, { signal: controller.signal, cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "회차와 제외 정보를 불러오지 못했습니다.");
        if (data.weekStart !== weekStart || !Array.isArray(data.slots) || !Array.isArray(data.exceptions)) throw new Error("주차 정보를 다시 확인해 주세요.");
        if (!controller.signal.aborted) setResult({ request, data });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ request, error: error instanceof Error ? error.message : "주차 정보를 다시 확인해 주세요." });
      }
    }
    void load();
    return () => controller.abort();
  }, [weekStart, initialData, request]);

  const current = result?.request === request ? result : undefined;
  const data = weekStart === initialData.weekStart ? initialData : current?.data;
  return { data, loading: Boolean(weekStart && !data && !current?.error), error: current?.error, retry: () => setAttempt(value => value + 1) };
}
