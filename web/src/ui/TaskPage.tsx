import { formatForRegion, todayIn } from '@ultodo/shared/calendar';
import type { ResolvedTask } from '@ultodo/shared/day';
import type { RepeatRule, TaskType } from '@ultodo/shared/types';
import { ChevronLeft, X } from 'lucide-react';
import { useState } from 'react';
import type { SubtaskHandlers } from './contracts';
import { Subtasks } from './Subtasks';
import { TypeBadge } from './TypeBadge';
import './TaskPage.css';

const kindNames = { regular: 'Regular', carryon: 'Carry-on', daily: 'Daily' } as const;
const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function describeRepeat(rule: RepeatRule): string {
  if (rule.kind === 'everyDay') return 'Every day';
  if (rule.kind === 'everyNDays') return `Every ${rule.n} days`;

  return rule.days.map((day) => `${dayNames[day - 1]}s`).join(', ');
}

// R14.5 - editing never starts with a selection. The cursor lands at the end.
function cursorToEnd(element: HTMLInputElement | HTMLTextAreaElement) {
  element.setSelectionRange(element.value.length, element.value.length);
}

export interface TaskPageProps extends SubtaskHandlers {
  resolved: ResolvedTask;
  // createdAt is an instant. Which calendar day that was depends on where you are.
  timezone: string;
  onBack: () => void;
  onTitleChange: (title: string) => void;
  onDescriptionChange: (description: string) => void;
  onCycleType: (next: TaskType) => void;
  onDelete: () => void;
}

// R14.14 - one component. Under 768px it fills the screen; above, the same markup
// is a panel beside the day.
export function TaskPage({
  resolved,
  timezone,
  onBack,
  onTitleChange,
  onDescriptionChange,
  onCycleType,
  onDelete,
  onToggleSubtask,
  onAddSubtask,
}: TaskPageProps) {
  const { task, subtasks } = resolved;
  const [addingStep, setAddingStep] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  return (
    <article className="page" aria-label={task.title}>
      <header className="page-head">
        <button type="button" className="page-back" aria-label="Back" onClick={onBack}>
          <ChevronLeft size={22} aria-hidden="true" />
        </button>

        <TypeBadge
          type={task.type}
          onCycle={task.kind === 'daily' ? undefined : onCycleType}
        />
        <span className="page-kind">{kindNames[task.kind]}</span>
      </header>

      <div className="page-field">
        <input
          className="page-title"
          value={task.title}
          aria-label="Title"
          onFocus={(event) => cursorToEnd(event.target)}
          onChange={(event) => onTitleChange(event.target.value)}
        />
        {task.title && (
          <button
            type="button"
            className="page-clear"
            aria-label="Clear title"
            onClick={() => onTitleChange('')}
          >
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="page-field">
        <textarea
          className="page-description"
          value={task.description}
          placeholder="Add a description"
          aria-label="Description"
          rows={6}
          onFocus={(event) => cursorToEnd(event.target)}
          onChange={(event) => onDescriptionChange(event.target.value)}
        />
        {task.description && (
          <button
            type="button"
            className="page-clear"
            aria-label="Clear description"
            onClick={() => onDescriptionChange('')}
          >
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>

      <section className="page-steps" aria-label="Steps">
        <div className="page-steps-head">
          <h2 className="page-heading">Steps</h2>
          <button type="button" className="page-add-step" onClick={() => setAddingStep(true)}>
            Add step
          </button>
        </div>

        <Subtasks
          subtasks={subtasks}
          adding={addingStep}
          onToggleSubtask={onToggleSubtask}
          onAddSubtask={onAddSubtask}
          onDoneAdding={() => setAddingStep(false)}
        />
      </section>

      <dl className="page-dates">
        <dt>{task.kind === 'daily' ? 'Repeats' : 'Date'}</dt>
        <dd>
          {task.kind === 'daily'
            ? describeRepeat(task.repeat)
            : formatForRegion(resolved.date, { dateStyle: 'full' })}
        </dd>

        <dt>Created</dt>
        <dd>{formatForRegion(todayIn(timezone, new Date(task.createdAt)), { dateStyle: 'medium' })}</dd>
      </dl>

      <footer className="page-foot">
        {confirmingDelete ? (
          <>
            <p className="page-warning">Delete this task from every date?</p>
            <button type="button" className="page-delete" onClick={onDelete}>
              Delete from every date
            </button>
            <button type="button" className="page-keep" onClick={() => setConfirmingDelete(false)}>
              Keep it
            </button>
          </>
        ) : (
          <button
            type="button"
            className="page-delete"
            onClick={() => setConfirmingDelete(true)}
          >
            Delete
          </button>
        )}
      </footer>
    </article>
  );
}
