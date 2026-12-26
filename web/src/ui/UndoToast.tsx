import { useEffect } from 'react';
import './UndoToast.css';

export interface UndoToastProps {
  message: string;
  onUndo: () => void;
  onDismiss: () => void;
  afterMs?: number;
}

// R14.6 - one level of undo after anything bulky or destructive. Mounted by the
// caller when there is something to undo, so there is no empty toast state here.
export function UndoToast({ message, onUndo, onDismiss, afterMs = 6000 }: UndoToastProps) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, afterMs);
    return () => clearTimeout(timer);
  }, [message, afterMs, onDismiss]);

  return (
    <div className="toast" role="status">
      <span className="toast-message">{message}</span>
      <button
        type="button"
        className="toast-undo"
        onClick={() => {
          onUndo();
          onDismiss();
        }}
      >
        Undo
      </button>
    </div>
  );
}
