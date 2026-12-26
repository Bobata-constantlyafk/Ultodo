import type { RepeatRule, TaskKind, TaskType } from '@ultodo/shared/types';
import { useState } from 'react';
import { RepeatPicker } from './RepeatPicker';
import './CreateTask.css';

export interface NewTask {
  title: string;
  type: TaskType;
  kind: TaskKind;
  repeat: RepeatRule | null;
}

export interface CreateTaskProps {
  // R7.7 - carry-on is only offered on today.
  isToday: boolean;
  onCreate: (task: NewTask) => void;
}

const types: TaskType[] = ['A', 'B', 'C'];

export function CreateTask({ isToday, onCreate }: CreateTaskProps) {
  const [title, setTitle] = useState('');
  const [type, setType] = useState<TaskType>('B');
  const [kind, setKind] = useState<TaskKind>('regular');
  const [repeat, setRepeat] = useState<RepeatRule>({ kind: 'everyDay' });

  const daily = kind === 'daily';

  // R3.19 - a daily task is type C and nothing else, so the type chips go away
  // rather than sitting there lying about a choice.
  const chooseKind = (next: TaskKind) => {
    setKind(next);
    if (next === 'daily') setType('C');
  };

  const submit = () => {
    const trimmed = title.trim();
    if (!trimmed) return;

    onCreate({ title: trimmed, type, kind, repeat: daily ? repeat : null });
    setTitle('');
  };

  const kinds: Array<{ value: TaskKind; label: string }> = [
    { value: 'regular', label: 'Regular' },
    ...(isToday ? [{ value: 'carryon' as const, label: 'Carry-on' }] : []),
    { value: 'daily', label: 'Daily' },
  ];

  return (
    <div className="create">
      <div className="create-chips">
        {!daily && (
          <div className="chips" role="group" aria-label="Type">
            {types.map((value) => (
              <button
                key={value}
                type="button"
                className="chip"
                aria-pressed={type === value}
                onClick={() => setType(value)}
              >
                {value}
              </button>
            ))}
          </div>
        )}

        <div className="chips" role="group" aria-label="Kind">
          {kinds.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              className="chip"
              aria-pressed={kind === value}
              onClick={() => chooseKind(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {daily && <RepeatPicker value={repeat} onChange={setRepeat} />}

      <input
        className="create-input"
        value={title}
        placeholder="Add a task"
        aria-label="Add a task"
        onChange={(event) => setTitle(event.target.value)}
        onKeyDown={(event) => event.key === 'Enter' && submit()}
      />
    </div>
  );
}
