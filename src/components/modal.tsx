"use client";

import { X } from "lucide-react";
import { Dialog } from "@base-ui/react/dialog";
import { type ReactNode, type RefObject } from "react";

import { Button } from "@/components/ui/button";

type ModalSize = "md" | "lg";

type ModalProps = {
  open: boolean;
  title: string;
  description?: ReactNode;
  onClose: () => void;
  cancelLabel?: string;
  confirmLabel?: string;
  confirmVariant?: "default" | "destructive";
  confirmDisabled?: boolean;
  onConfirm?: () => void;
  children?: ReactNode;
  size?: ModalSize;
  showDefaultActions?: boolean;
  finalFocus?: RefObject<HTMLElement | null>;
};

export function Modal({
  open,
  title,
  description,
  onClose,
  cancelLabel = "취소",
  confirmLabel = "확인",
  confirmVariant = "default",
  confirmDisabled = false,
  onConfirm,
  children,
  size = "md",
  showDefaultActions = true,
  finalFocus,
}: ModalProps) {
  return (
    <Dialog.Root open={open} onOpenChange={(nextOpen) => { if (!nextOpen) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="modal-backdrop" />
        <div className="modal-positioner">
      <Dialog.Popup className={`modal-panel modal-panel-${size}`} finalFocus={finalFocus}>
        <div className="modal-head">
          <Dialog.Title render={<h3 />}>{title}</Dialog.Title>
          <Button
            type="button"
            aria-label="닫기"
            onClick={onClose}
            variant="ghost"
            size="icon-sm"
          >
            <X size={18} />
          </Button>
        </div>

        {description ? <Dialog.Description render={<p />}>{description}</Dialog.Description> : null}
        {children}

        {showDefaultActions ? (
          <div className="modal-actions">
            <Button variant="outline" type="button" onClick={onClose}>
              {cancelLabel}
            </Button>
            <Button type="button" variant={confirmVariant} disabled={confirmDisabled} onClick={onConfirm ?? onClose}>
              {confirmLabel}
            </Button>
          </div>
        ) : null}
      </Dialog.Popup>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function NoticeModal({ open, title, description, onClose, finalFocus }: Pick<ModalProps, "open" | "title" | "description" | "onClose" | "finalFocus">) {
  return <Modal open={open} title={title} description={description} onClose={onClose} finalFocus={finalFocus} showDefaultActions={false}>
    <div className="modal-actions">
      <Button type="button" onClick={onClose}>확인</Button>
    </div>
  </Modal>;
}
