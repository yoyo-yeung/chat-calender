import { useEffect, useRef } from 'react';

export function useModalDialog(initialFocus?: string) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement;
    element?.showModal();
    if (initialFocus)
      element?.querySelector<HTMLElement>(initialFocus)?.focus();
    return () => {
      element?.close();
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus();
      else document.querySelector<HTMLElement>('main[tabindex]')?.focus();
    };
  }, [initialFocus]);
  return dialog;
}
