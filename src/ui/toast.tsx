'use client';

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

type Say = (text: string) => void;
const ToastContext = createContext<Say>(() => undefined);

/** Shows a short line at the bottom of the screen after something is done. */
export function useToast(): Say {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [text, setText] = useState('');
  const [show, setShow] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const say = useCallback<Say>((next) => {
    setText(next);
    setShow(true);
    clearTimeout(timer.current);
    // Long enough to read a full sentence at a calm pace.
    timer.current = setTimeout(() => {
      setShow(false);
    }, 7000);
  }, []);
  return (
    <ToastContext.Provider value={say}>
      {children}
      <div className={show ? 'toast show' : 'toast'} role="status" aria-live="polite">
        <span>{text}</span>
        <button
          type="button"
          onClick={() => {
            setShow(false);
          }}
        >
          OK
        </button>
      </div>
    </ToastContext.Provider>
  );
}
