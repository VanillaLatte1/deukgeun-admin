"use client";

import { useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";

// Server props remain the source of truth, including back/forward navigation.
// Optimistic selections are displayed while the matching server view loads.
export function useQueryFilter<T extends Record<string, string>>(pathname: string, values: T) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [filters, setFilters] = useOptimistic(values, (current, patch: Partial<T>) => ({ ...current, ...patch }));

  function updateFilters(patch: Partial<T>) {
    const next = { ...filters, ...patch };
    startTransition(() => {
      setFilters(patch);
      router.push(`${pathname}?${new URLSearchParams(next)}`, { scroll: false });
    });
  }

  return { filters, updateFilters, pending };
}
