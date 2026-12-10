import { Toaster as SonnerToaster } from 'sonner';

export function Toaster() {
  return (
    <SonnerToaster
      position="bottom-right"
      duration={5000}
      closeButton
      mobileOffset={{ bottom: 88, left: 16, right: 16 }}
      toastOptions={{
        className: 'rounded-[10px] border border-divider bg-surface text-text shadow-md',
        classNames: {
          closeButton: '!h-7 !w-7 !min-h-7 !min-w-7',
        },
      }}
    />
  );
}
