"use client";

import { useState, type RefObject } from "react";
import { NoticeModal } from "@/components/modal";

type ActionFeedback = { ok: boolean; message: string; submittedAt: number };

/** Dismiss one response, while showing the next attempt even with the same message. */
export function ActionFeedbackModal({ state, enabled = true, finalFocus }: {
  state: ActionFeedback;
  enabled?: boolean;
  finalFocus?: RefObject<HTMLElement | null>;
}) {
  const [dismissedState, setDismissedState] = useState<ActionFeedback | null>(null);

  return <NoticeModal
    open={enabled && Boolean(state.message) && state.submittedAt > 0 && state !== dismissedState}
    title={state.ok ? "처리 완료" : "확인해 주세요"}
    description={state.message}
    onClose={() => setDismissedState(state)}
    finalFocus={finalFocus}
  />;
}
