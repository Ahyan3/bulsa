/** A few options side by side, all visible, in place of a dropdown. */
export function Choices({
  name,
  label,
  options,
  defaultValue,
  className,
}: {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  defaultValue: string;
  className?: string;
}) {
  return (
    <fieldset className={className}>
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <div className="flex gap-2">
        {options.map((o) => (
          <label
            key={o.value}
            className="press flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-md border border-border bg-background px-2 text-center text-sm font-medium has-checked:border-primary has-checked:bg-primary/10 has-focus-visible:ring-2 has-focus-visible:ring-ring"
          >
            <input type="radio" name={name} value={o.value} defaultChecked={o.value === defaultValue} className="sr-only" />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
