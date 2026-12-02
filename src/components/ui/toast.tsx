"use client";

import { Toast } from "@base-ui/react/toast";
import { CircleCheck, X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

const toastManager = Toast.createToastManager();

export function showSuccessToast(message = "저장되었습니다") {
  toastManager.add({ title: message, type: "success", priority: "low" });
}

function ToastViewport() {
  const { toasts } = Toast.useToastManager();
  return (
    <Toast.Portal>
      <Toast.Viewport className="app-toast-viewport" aria-label="알림">
        {toasts.map(toast => (
          <Toast.Root key={toast.id} toast={toast} className="app-toast">
            <CircleCheck className="app-toast-icon" size={20} aria-hidden="true" />
            <Toast.Content className="app-toast-content">
              <Toast.Title className="app-toast-title" />
            </Toast.Content>
            <Toast.Close aria-label="알림 닫기" render={<Button variant="ghost" size="icon-xs" />}>
              <X size={16} aria-hidden="true" />
            </Toast.Close>
          </Toast.Root>
        ))}
      </Toast.Viewport>
    </Toast.Portal>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  return (
    <Toast.Provider toastManager={toastManager} timeout={3500} limit={3}>
      {children}
      <ToastViewport />
    </Toast.Provider>
  );
}
