import type { ResolvedTask } from '@ultodo/shared/day';
import type { ISODate } from '@ultodo/shared/types';
import './DaySquare.css';

export interface DaySquareProps {
  date: ISODate;
  label: string;
  // Already in day order: resolveDay sorts by type and pins daily last.
  tasks: ResolvedTask[];
  limit: number;
  isToday?: boolean;
  onOpen: (date: ISODate) => void;
}

// Read-only (R5.14-R5.16). The square itself opens the day; nothing inside it is
// a control, so there is no way to tick a task from a week or a month.
export function DaySquare({ date, label, tasks, limit, isToday, onOpen }: DaySquareProps) {
  const shown = tasks.slice(0, limit);
  const hidden = tasks.length - shown.length;

  return (
    <button
      type="button"
      className="square"
      aria-current={isToday ? 'date' : undefined}
      aria-label={`${label}, ${tasks.length} tasks`}
      onClick={() => onOpen(date)}
    >
      <span className="square-label">{label}</span>

      <span className="square-tasks">
        {shown.map(({ task, done }) => (
          <span
            key={task.id}
            className="square-task"
            data-kind={task.kind}
            data-type={task.type}
            data-done={done || undefined}
          >
            {task.title}
          </span>
        ))}

        {hidden > 0 && <span className="square-more">+{hidden} more</span>}
      </span>
    </button>
  );
}
