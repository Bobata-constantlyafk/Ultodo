import type { TaskType } from '@ultodo/shared/types';
import './TypeBadge.css';

const cycle: Record<TaskType, TaskType> = { A: 'B', B: 'C', C: 'A' };

export interface TypeBadgeProps {
  type: TaskType;
  // Leave this out and the badge is inert text. Daily tasks are permanently
  // type C, so a cycling badge there would be a lie and a dead tap target.
  onCycle?: ((next: TaskType) => void) | undefined;
}

export function TypeBadge({ type, onCycle }: TypeBadgeProps) {
  if (!onCycle) {
    return (
      <span className="badge" data-type={type} aria-label={`Type ${type}`}>
        {type}
      </span>
    );
  }

  return (
    <button
      type="button"
      className="badge badge-button"
      data-type={type}
      aria-label={`Type ${type}, change`}
      onClick={() => onCycle(cycle[type])}
    >
      {type}
    </button>
  );
}
