import type { ResolvedSubtask } from '@ultodo/shared/day';
import { useState } from 'react';
import type { SubtaskHandlers } from './contracts';
import './Subtasks.css';

export interface SubtasksProps extends SubtaskHandlers {
  subtasks: ResolvedSubtask[];
  // The add-step input only exists once "add step" has been chosen (R14.15).
  adding: boolean;
  onDoneAdding: () => void;
}

// R14.9 - plain bullets, nothing else on them. The bullet is the target, so there
// is no tick box here (R14.12).
export function Subtasks({
  subtasks,
  adding,
  onToggleSubtask,
  onAddSubtask,
  onDoneAdding,
}: SubtasksProps) {
  const [draft, setDraft] = useState('');

  const submit = () => {
    const title = draft.trim();
    if (!title) return;

    onAddSubtask(title);
    setDraft('');
  };

  return (
    <div className="steps">
      <ul className="steps-list">
        {subtasks.map(({ subtask, done }) => (
          <li key={subtask.id}>
            <button
              type="button"
              className="step"
              aria-pressed={done}
              onClick={() => onToggleSubtask(subtask.id, !done)}
            >
              <span className="step-bullet" aria-hidden="true" />
              <span className="step-title">{subtask.title}</span>
            </button>
          </li>
        ))}
      </ul>

      {adding && (
        <input
          className="steps-input"
          autoFocus
          value={draft}
          placeholder="Add a step"
          aria-label="Add a step"
          onChange={(event) => setDraft(event.target.value)}
          onBlur={onDoneAdding}
          onKeyDown={(event) => {
            if (event.key === 'Enter') submit();
            if (event.key === 'Escape') onDoneAdding();
          }}
        />
      )}
    </div>
  );
}
