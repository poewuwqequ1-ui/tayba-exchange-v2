import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

interface ToastState {
  msg: string;
  kind: 'success' | 'error';
}

const ToastCtx = createContext<(msg: string, kind?: 'success' | 'error') => void>(() => {});

export function useToast() {
  return useContext(ToastCtx);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);

  const show = useCallback((msg: string, kind: 'success' | 'error' = 'success') => {
    setToast({ msg, kind });
    window.setTimeout(() => setToast(null), 2600);
  }, []);

  return (
    <ToastCtx.Provider value={show}>
      {children}
      {toast && (
        <div className={`toast toast-${toast.kind}`} role="status">
          {toast.msg}
        </div>
      )}
    </ToastCtx.Provider>
  );
}
