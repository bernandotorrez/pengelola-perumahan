import { Toaster as SonnerToaster } from 'sonner';

export function Toaster() {
  return (
    <SonnerToaster
      position="bottom-right"
      duration={5000}
      closeButton
      toastOptions={{
        className: 'rounded-[10px] border border-divider bg-surface text-text shadow-md',
      }}
    />
  );
}
