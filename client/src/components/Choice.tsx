interface Props {
  label: string;
  options: readonly number[];
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}

/** A labelled row of number buttons, one of them selected. */
export function Choice({ label, options, value, onChange, disabled }: Props) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-1.5 text-sm text-muted">{label}</p>
      <div className="flex gap-2">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            className="btn flex-1"
            aria-pressed={option === value}
            disabled={disabled}
            onClick={() => onChange(option)}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}
