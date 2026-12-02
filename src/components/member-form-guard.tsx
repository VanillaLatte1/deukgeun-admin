"use client";

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Modal } from "@/components/modal";

type FormStatus = { dirty: boolean; pending: boolean };
const GuardContext = createContext<(id: string, status?: FormStatus) => void>(() => {});
type HistoryNavigationEvent = Event & {
  navigationType: string;
  hashChange: boolean;
  destination: { key: string };
};
type HistoryNavigation = EventTarget & { traverseTo: (key: string) => unknown };

export function MemberFormGuard({ children }: { children: ReactNode }) {
  const forms = useRef(new Map<string, FormStatus>());
  const allowLeave = useRef(false);
  const continueNavigation = useRef<null | (() => void)>(null);
  const [prompt, setPrompt] = useState<"changes" | "saving" | null>(null);
  const register = useCallback((id: string, status?: FormStatus) => {
    if (status) forms.current.set(id, status);
    else forms.current.delete(id);
    setPrompt(current => current === "saving" && ![...forms.current.values()].some(s => s.pending)
      ? [...forms.current.values()].some(s => s.dirty) ? "changes" : null
      : current);
  }, []);

  useEffect(() => {
    const blocked = () => !allowLeave.current && [...forms.current.values()].some(s => s.dirty || s.pending);
    const ask = (proceed: () => void) => {
      continueNavigation.current = proceed;
      setPrompt([...forms.current.values()].some(s => s.pending) ? "saving" : "changes");
    };
    const onClick = (event: MouseEvent) => {
      if (!blocked() || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      const target = new URL(link.href, location.href);
      if (target.origin === location.origin && target.pathname === location.pathname && target.search === location.search) return;
      event.preventDefault();
      event.stopPropagation();
      ask(() => window.location.assign(link.href));
    };
    const onSubmit = (event: SubmitEvent) => {
      const form = event.target;
      if (!blocked() || !(form instanceof HTMLFormElement) || !form.getAttribute("action")?.startsWith("/auth/")) return;
      event.preventDefault();
      event.stopPropagation();
      ask(() => form.requestSubmit(event.submitter));
    };
    const onUnload = (event: BeforeUnloadEvent) => {
      if (!blocked()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    // Supported browsers can cancel history traversal before React unmounts the forms.
    const navigation = (window as Window & { navigation?: HistoryNavigation }).navigation;
    const onNavigate = (event: Event) => {
      const navigationEvent = event as HistoryNavigationEvent;
      if (!blocked() || !event.cancelable || navigationEvent.navigationType !== "traverse" || navigationEvent.hashChange) return;
      event.preventDefault();
      ask(() => navigation?.traverseTo(navigationEvent.destination.key));
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    window.addEventListener("beforeunload", onUnload);
    navigation?.addEventListener("navigate", onNavigate);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
      window.removeEventListener("beforeunload", onUnload);
      navigation?.removeEventListener("navigate", onNavigate);
    };
  }, []);

  return <GuardContext.Provider value={register}>
    {children}
    <Modal open={prompt !== null} title={prompt === "saving" ? "저장 중입니다" : "저장하지 않은 변경사항이 있습니다"}
      description={prompt === "saving" ? "저장이 끝난 뒤 이동해 주세요." : "이동하면 저장하지 않은 입력은 사라집니다."}
      cancelLabel="계속 작성" confirmLabel="저장하지 않고 이동" confirmDisabled={prompt === "saving"}
      onClose={() => { setPrompt(null); continueNavigation.current = null; }}
      onConfirm={() => {
        if ([...forms.current.values()].some(s => s.pending)) return;
        allowLeave.current = true;
        setPrompt(null);
        continueNavigation.current?.();
      }} />
  </GuardContext.Provider>;
}

export function useMemberFormGuard() {
  const id = useId();
  const register = useContext(GuardContext);
  useEffect(() => () => register(id), [id, register]);
  return useCallback((status: FormStatus) => register(id, status), [id, register]);
}
