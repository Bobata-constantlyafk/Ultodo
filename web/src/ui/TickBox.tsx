import './TickBox.css';

export interface TickBoxProps {
  done: boolean;
  label: string;
  onToggle: (done: boolean) => void;
}

// A real checkbox under a drawn box, so Space, screen readers and form semantics
// come for free rather than being reimplemented with ARIA.
export function TickBox({ done, label, onToggle }: TickBoxProps) {
  return (
    <label className="tick">
      <input
        type="checkbox"
        className="tick-input"
        checked={done}
        aria-label={label}
        onChange={(event) => onToggle(event.target.checked)}
      />
      <span className="tick-box" aria-hidden="true" />
    </label>
  );
}
