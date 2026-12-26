import type { ResolvedTask } from '@ultodo/shared/day';
import type { TaskKind, TaskType } from '@ultodo/shared/types';
import { ChevronDown, ChevronRight, MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import type { SubtaskHandlers, TaskAction } from './contracts';
import { Subtasks } from './Subtasks';
import { TaskActions } from './TaskActions';
import { TickBox } from './TickBox';
import { TypeBadge } from './TypeBadge';
import { useSwipeRight } from './useSwipe';
import './TaskRow.css';

export interface TaskRowProps extends SubtaskHandlers {
  resolved: ResolvedTask;
  isToday: boolean;
  subtasksOpen: boolean;
  actionsOpen: boolean;
  onToggleDone: (done: boolean) => void;
  onCycleType: (next: TaskType) => void;
  onToggleSubtasks: () => void;
  onToggleActions: () => void;
  onOpenTask: () => void;
  onAction: (action: TaskAction) => void;
}

// Which kind change the swipe performs, or none. Daily can never change kind
// (R3.21) and carry-on can only be created on today (R3.14).
function swipeActionFor(kind: TaskKind, isToday: boolean): TaskAction | null {
  if (kind === 'carryon') return 'makeRegular';
  if (kind === 'regular' && isToday) return 'makeCarryOn';
  return null;
}

export function TaskRow({
  resolved,
  isToday,
  subtasksOpen,
  actionsOpen,
  onToggleDone,
  onCycleType,
  onToggleSubtasks,
  onToggleActions,
  onOpenTask,
  onAction,
  onToggleSubtask,
  onAddSubtask,
}: TaskRowProps) {
  const { task, done, missed, subtasks } = resolved;
  const [addingStep, setAddingStep] = useState(false);

  const swipe = swipeActionFor(task.kind, isToday);
  const { offset, handlers } = useSwipeRight(swipe ? () => onAction(swipe) : null);

  const act = (action: TaskAction) => {
    if (action === 'addStep') {
      setAddingStep(true);
      if (!subtasksOpen) onToggleSubtasks();
    }
    onAction(action);
  };

  const ticked = subtasks.filter((step) => step.done).length;
  const Arrow = subtasksOpen ? ChevronDown : ChevronRight;

  return (
    <div className="row-group" data-kind={task.kind}>
      <div
        className="row"
        data-done={done || undefined}
        data-missed={missed || undefined}
        style={offset ? { transform: `translateX(${offset}px)` } : undefined}
        {...handlers}
      >
        <TypeBadge
          type={task.type}
          onCycle={task.kind === 'daily' ? undefined : onCycleType}
        />
        <TickBox done={done} label={task.title} onToggle={onToggleDone} />

        <button type="button" className="row-title" onClick={onOpenTask}>
          {task.title}
        </button>

        {subtasks.length > 0 && (
          <button
            type="button"
            className="row-steps"
            aria-expanded={subtasksOpen}
            aria-label={`${ticked} of ${subtasks.length} steps done`}
            onClick={onToggleSubtasks}
          >
            <span className="row-count">
              {ticked}/{subtasks.length}
            </span>
            <Arrow size={16} aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          className="row-actions"
          aria-expanded={actionsOpen}
          aria-label="Task actions"
          onClick={onToggleActions}
        >
          <MoreHorizontal size={18} aria-hidden="true" />
        </button>
      </div>

      {subtasksOpen && (
        <Subtasks
          subtasks={subtasks}
          adding={addingStep}
          onToggleSubtask={onToggleSubtask}
          onAddSubtask={onAddSubtask}
          onDoneAdding={() => setAddingStep(false)}
        />
      )}

      <TaskActions
        open={actionsOpen}
        context={{ kind: task.kind, done, isToday }}
        onAction={act}
      />
    </div>
  );
}
