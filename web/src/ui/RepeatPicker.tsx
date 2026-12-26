import type { RepeatRule, Weekday } from '@ultodo/shared/types';

const weekdays: Array<{ day: Weekday; short: string; name: string }> = [
  { day: 1, short: 'M', name: 'Monday' },
  { day: 2, short: 'T', name: 'Tuesday' },
  { day: 3, short: 'W', name: 'Wednesday' },
  { day: 4, short: 'T', name: 'Thursday' },
  { day: 5, short: 'F', name: 'Friday' },
  { day: 6, short: 'S', name: 'Saturday' },
  { day: 7, short: 'S', name: 'Sunday' },
];

const shapes = [
  { kind: 'everyDay', label: 'Every day' },
  { kind: 'weekdays', label: 'Weekdays' },
  { kind: 'everyNDays', label: 'Every N days' },
] as const;

function blank(kind: RepeatRule['kind']): RepeatRule {
  if (kind === 'weekdays') return { kind, days: [1] };
  if (kind === 'everyNDays') return { kind, n: 7 };
  return { kind: 'everyDay' };
}

export interface RepeatPickerProps {
  value: RepeatRule;
  onChange: (rule: RepeatRule) => void;
}

// R3.16 - the three rules, chosen before the task exists, because nothing can
// become daily later (R3.21).
export function RepeatPicker({ value, onChange }: RepeatPickerProps) {
  const toggleDay = (day: Weekday) => {
    if (value.kind !== 'weekdays') return;

    const days = value.days.includes(day)
      ? value.days.filter((chosen) => chosen !== day)
      : [...value.days, day].sort((a, b) => a - b);

    if (days.length > 0) onChange({ kind: 'weekdays', days });
  };

  return (
    <div className="create-repeat">
      <div className="chips" role="group" aria-label="How often">
        {shapes.map(({ kind, label }) => (
          <button
            key={kind}
            type="button"
            className="chip"
            aria-pressed={value.kind === kind}
            onClick={() => onChange(blank(kind))}
          >
            {label}
          </button>
        ))}
      </div>

      {value.kind === 'weekdays' && (
        <div className="chips" role="group" aria-label="Which days">
          {weekdays.map(({ day, short, name }) => (
            <button
              key={day}
              type="button"
              className="chip chip-day"
              aria-pressed={value.days.includes(day)}
              aria-label={name}
              onClick={() => toggleDay(day)}
            >
              {short}
            </button>
          ))}
        </div>
      )}

      {value.kind === 'everyNDays' && (
        <label className="create-every">
          Every
          <input
            type="number"
            className="create-every-input"
            min={2}
            max={365}
            value={value.n}
            aria-label="Number of days between occurrences"
            onChange={(event) =>
              onChange({ kind: 'everyNDays', n: Math.max(2, Number(event.target.value) || 2) })
            }
          />
          days
        </label>
      )}
    </div>
  );
}
