"use client";

import { useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { useFocusTrap } from "@/lib/focus-trap";

export type ModalSize = "sm" | "md" | "lg";

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: ModalSize;
  closeOnBackdropClick?: boolean;
  showCloseButton?: boolean;
}

const sizeClasses: Record<ModalSize, string> = {
  sm: "max-w-[460px]",
  md: "max-w-[580px]",
  lg: "max-w-[780px]",
};

export function Modal({
  isOpen,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
  closeOnBackdropClick = true,
  showCloseButton = true,
}: ModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useFocusTrap(dialogRef, isOpen, onClose);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      data-testid="modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#16191f]/50 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (closeOnBackdropClick && event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={`w-full ${sizeClasses[size]} rounded-[4px] border border-[#d5dbdb] bg-white shadow-lg focus:outline-none`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#eaeded] bg-[#fafafa] px-5 py-3.5">
          <div>
            <h2
              id={titleId}
              className="text-[18px] leading-6 font-bold text-[#16191f]"
            >
              {title}
            </h2>
            {description ? (
              <p
                id={descriptionId}
                className="mt-0.5 text-[12px] leading-4 text-[#545b64]"
              >
                {description}
              </p>
            ) : null}
          </div>
          {showCloseButton ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="rounded-[2px] p-1 text-[#545b64] hover:bg-[#eaeded] hover:text-[#16191f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0972d3]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <div className="px-5 py-4 text-[13px] leading-5 text-[#16191f]">
          {children}
        </div>
        {footer ? (
          <div className="flex items-center justify-end gap-2 border-t border-[#eaeded] bg-[#fafafa] px-5 py-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
