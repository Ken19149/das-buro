import { Check } from "lucide-react";
import { type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../utils";

// Large, accessible form field for customer-facing forms (older users:
// big text, visible labels, hints and errors spelled out under the input).

type FieldProps = {
  id: string;
  label: string;
  hint?: string;
  error?: string; // translation key
  optional?: boolean;
  children: ReactNode;
};

export function Field({
  id,
  label,
  hint,
  error,
  optional,
  children,
}: FieldProps) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-lg font-semibold">
        {label}
        {optional && (
          <span className="text-muted-foreground ml-2 text-base font-normal">
            ({t("common.optional")})
          </span>
        )}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="text-muted-foreground text-base">
          {hint}
        </p>
      )}
      {children}
      {error && (
        <p
          id={`${id}-error`}
          role="alert"
          className="text-destructive text-base font-medium"
        >
          {t(error)}
        </p>
      )}
    </div>
  );
}

export const bigInputClass =
  "border-input bg-background focus-visible:ring-ring h-14 w-full rounded-md border px-4 text-lg focus-visible:outline-none focus-visible:ring-2";

/** Big selectable option (radio-like), used instead of small dropdowns. */
export function ChoiceButton({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        "flex min-h-14 w-full items-center justify-between gap-3 rounded-md border-2 px-4 py-3 text-left text-lg transition-colors",
        selected
          ? "border-primary bg-primary text-primary-foreground font-semibold"
          : "border-input bg-background hover:border-primary/50",
      )}
    >
      <span className="min-w-0 break-words">{children}</span>
      <span
        aria-hidden="true"
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-full border-2",
          selected
            ? "border-primary-foreground bg-primary-foreground text-primary"
            : "border-input",
        )}
      >
        {selected && <Check className="size-5" strokeWidth={3} />}
      </span>
    </button>
  );
}
