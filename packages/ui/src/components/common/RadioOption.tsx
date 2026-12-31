import type { ReactNode } from "react";
import { useId } from "react";

/** One of several exclusive choices, framed, with a line below its label that explains it. The options of one question share a group name. */
export function RadioOption({
  label,
  groupName,
  checked,
  disabled = false,
  onSelect,
  children,
}: {
  label: string;
  groupName: string;
  checked: boolean;
  disabled?: boolean;
  onSelect: () => void;
  /** The explanation, read out as the option's description. */
  children: ReactNode;
}) {
  const labelId = useId();
  const hintId = useId();
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded border border-line px-3 py-2 text-sm has-checked:border-accent has-checked:bg-accent-soft has-disabled:cursor-not-allowed has-disabled:opacity-50">
      <input
        type="radio"
        name={groupName}
        className="mt-1"
        checked={checked}
        disabled={disabled}
        aria-labelledby={labelId}
        aria-describedby={hintId}
        onChange={onSelect}
      />
      <span className="flex flex-col">
        <span id={labelId} className="text-fg">
          {label}
        </span>
        <span id={hintId} className="text-xs text-fg-muted">
          {children}
        </span>
      </span>
    </label>
  );
}
