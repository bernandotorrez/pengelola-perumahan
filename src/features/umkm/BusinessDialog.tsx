import type { ReactNode, RefObject } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export function BusinessDialog({
  title,
  description,
  pending,
  onClose,
  trigger,
  children,
}: {
  title: string;
  description: string;
  pending: boolean;
  onClose: () => void;
  trigger: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const target = trigger.current;
          if (target?.isConnected && !target.matches(':disabled')) target.focus();
          else document.querySelector<HTMLElement>('main h1')?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle className="break-words">{title}</DialogTitle>
          <DialogDescription className="break-words">{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
