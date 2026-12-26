import type { TaskKind } from '@ultodo/shared/types';
import { useEffect, useState } from 'react';
import type { TaskAction } from './contracts';
import './TaskActions.css';

export interface ActionContext {
  kind: TaskKind;
  done: boolean;
  isToday: boolean;
}

const labels: Record<TaskAction, string> = {
  addStep: 'Add step',
  changeDate: 'Change date',
  changeType: 'Change type',
  makeCarryOn: 'Make carry-on',
  makeRegular: 'Make regular',
  delete: 'Delete',
  stop: 'Stop',
};

// R14.8, read against the rules each action depends on. Kept out of the component
// so the rule can be tested on its own and reused when the views wire this up.
export function actionsFor({ kind, done, isToday }: ActionContext): TaskAction[] {
  const actions: TaskAction[] = ['addStep'];

  if (!(kind === 'carryon' && !done)) actions.push('changeDate'); // R7.3 via R3.14
  if (kind !== 'daily') actions.push('changeType'); // daily is permanently type C
  if (kind === 'regular' && isToday) actions.push('makeCarryOn'); // R3.14
  if (kind === 'carryon') actions.push('makeRegular'); // R3.8
  actions.push(kind === 'daily' ? 'stop' : 'delete'); // R7.6

  return actions;
}

export interface TaskActionsProps {
  open: boolean;
  context: ActionContext;
  onAction: (action: TaskAction) => void;
}

export function TaskActions({ open, context, onAction }: TaskActionsProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    if (!open) setConfirmingDelete(false);
  }, [open]);

  if (!open) return null;

  // R7.5 - delete has to say what it does before it does it.
  if (confirmingDelete) {
    return (
      <div className="actions" role="group" aria-label="Confirm delete">
        <p className="actions-warning">Delete this task from every date?</p>
        <button type="button" className="action action-danger" onClick={() => onAction('delete')}>
          Delete from every date
        </button>
        <button type="button" className="action" onClick={() => setConfirmingDelete(false)}>
          Keep it
        </button>
      </div>
    );
  }

  return (
    <ul className="actions" aria-label="Task actions">
      {actionsFor(context).map((action) => (
        <li key={action}>
          <button
            type="button"
            className={action === 'delete' ? 'action action-danger' : 'action'}
            onClick={() => (action === 'delete' ? setConfirmingDelete(true) : onAction(action))}
          >
            {labels[action]}
          </button>
        </li>
      ))}
    </ul>
  );
}
