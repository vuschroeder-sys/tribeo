import { type ComponentProps, type ReactElement, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Trans } from "react-i18next";
import type { ParseKeys } from "i18next";
import type { Category } from "./data/api.ts";
import { dayNumber, dayOf, monthShort, weekday } from "./dates.ts";
import { type Message, number, say, t } from "./i18n.ts";
import { categoryLook } from "./lists.ts";

const PATHS = {
  back: "M15 5l-7 7 7 7", next: "M9 5l7 7-7 7", check: "M5 12.5l4.5 4.5L19 7.5", plus: "M12 5v14M5 12h14",
  heart: "M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z",
  alert: "M12 4l9 16H3zM12 10v4.5M12 17.3v.2",
} as const;

export function Icon({ name, size = 20 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** A text with links, buttons or bold words inside: `parts` are the tags named in the text. */
export const Rich = ({ text, values = {}, parts }: { text: ParseKeys; values?: Record<string, string | number>; parts: Record<string, ReactElement> }) => (
  // What a Provider typed may contain "<", so it is escaped for the search for tags, and back again.
  <Trans i18nKey={text as never} count={values.count as number} values={values} components={parts} shouldUnescape tOptions={{ interpolation: { escapeValue: true } }} />
);

/** The title of a page. It takes the focus when the page opens, so that keyboard and screen reader start there. */
export function PageTitle({ children, back }: { children: string; back?: { href: string; label: string } }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { document.title = t("site.pageTitle", { page: children }); }, [children]);
  // Not when only the language changes.
  useEffect(() => {
    window.scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
  }, []);
  return (
    <>
      {back && <a className="back" href={back.href}><Icon name="back" />{back.label}</a>}
      <h1 ref={title} tabIndex={-1}>{children}</h1>
    </>
  );
}

type ButtonLook = "main" | "line" | "plain";
export function Button({ look = "main", busy = false, className = "", children, onClick, ...rest }: ComponentProps<"button"> & { look?: ButtonLook; busy?: boolean }) {
  // Stays focusable while busy; a disabled button would lose the focus.
  return (
    <button type="button" {...rest} className={`button ${look} ${className}`} aria-disabled={busy || undefined} onClick={busy ? (event) => event.preventDefault() : onClick}>
      {busy ? t("site.oneMoment") : children}
    </button>
  );
}

export function DateTile({ category, startsAt, isQuiet = false }: { category: Category; startsAt: string; isQuiet?: boolean }) {
  const day = dayOf(startsAt);
  const { fill, ink } = categoryLook[category];
  return (
    <span className={`tile${isQuiet ? " quiet" : ""}`} style={isQuiet ? undefined : { background: fill, color: ink }}>
      <span>{weekday(day)}</span> <strong>{dayNumber(day)}</strong> <span>{monthShort(day)}</span>
    </span>
  );
}

export const Alert = ({ message }: { message: Message | null }) => (message ? <p className="refusal" role="alert"><Icon name="alert" />{say(message)}</p> : null);

interface FieldParts { id: string; "aria-describedby": string | undefined; "aria-invalid": true | undefined; "aria-required": true | undefined }

/** A label, a hint and a problem, tied to one input. */
export function Field({ label, hint, problem, counter, optional = false, className = "", children }: {
  /** How much of a limited text is used. */
  counter?: { used: number; max: number } | undefined;
  label: string; hint?: ReactNode; problem?: Message | undefined; optional?: boolean; className?: string; children: (parts: FieldParts) => ReactNode;
}) {
  const id = useId();
  const described = [hint && `${id}-hint`, counter && `${id}-counter`, problem && `${id}-problem`].filter(Boolean).join(" ") || undefined;
  const over = counter ? counter.used - counter.max : 0;
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{label}{optional && <span className="optional"> {t("site.optional")}</span>}</label>
      {hint && <p className="hint" id={`${id}-hint`}>{hint}</p>}
      {children({ id, "aria-describedby": described, "aria-invalid": problem ? true : undefined, "aria-required": optional ? undefined : true })}
      {counter && (
        <p className={over > 0 ? "counter over" : "counter"} id={`${id}-counter`}>
          {over > 0 ? t("counter.over", { over: number(over), max: number(counter.max) }) : t("counter.used", { used: number(counter.used), max: number(counter.max) })}
        </p>
      )}
      {problem && <p className="problem" id={`${id}-problem`}>{say(problem)}</p>}
    </div>
  );
}

type TextFieldProps = Omit<ComponentProps<typeof Field>, "children" | "counter"> & { maxLetters?: number } & { value: string; onText: (text: string) => void }
  & Pick<ComponentProps<"input">, "type" | "min" | "max" | "placeholder" | "autoComplete" | "inputMode"> & { rows?: number };
export function TextField({ label, hint, problem, optional, className, value, onText, rows, maxLetters, ...rest }: TextFieldProps) {
  return (
    <Field {...{ label, hint, problem }} counter={maxLetters ? { used: value.trim().length, max: maxLetters } : undefined} optional={optional ?? false} className={className ?? ""}>
      {(parts) => (rows
        ? <textarea {...parts} rows={rows} value={value} onChange={(event) => onText(event.target.value)} />
        : <input type="text" {...rest} {...parts} value={value} onChange={(event) => onText(event.target.value)} />)}
    </Field>
  );
}

/** A group of choices of which one is picked. */
export function Choices<V extends string>({ legend, hint, problem, options, value, onPick, look = "pills" }: {
  legend: string; hint?: ReactNode; problem?: Message | undefined; value: V | null; onPick: (value: V) => void; look?: "pills" | "drawings";
  options: { value: V; label: ReactNode; note?: string }[];
}) {
  const id = useId();
  const described = [hint && `${id}-hint`, problem && `${id}-problem`].filter(Boolean).join(" ") || undefined;
  return (
    <fieldset className="field" aria-describedby={described}>
      <legend>{legend}</legend>
      {hint && <p className="hint" id={`${id}-hint`}>{hint}</p>}
      <div className={look}>
        {options.map((option, index) => (
          <label key={option.value} className="choice">
            <input type="radio" name={id} checked={value === option.value} onChange={() => onPick(option.value)}
              aria-invalid={problem ? true : undefined} aria-describedby={option.note ? `${id}-${index}` : undefined} />
            <span className="choice-face">{option.label}{option.note && <small id={`${id}-${index}`}>{option.note}</small>}</span>
          </label>
        ))}
      </div>
      {problem && <p className="problem" id={`${id}-problem`}>{say(problem)}</p>}
    </fieldset>
  );
}

/** Asks before something that cannot be undone. The browser keeps the focus inside and closes it on Escape. */
export function Confirm({ title, children, action, keep, onConfirm, onClose }: {
  title: string; children: ReactNode; action: string; keep: string;
  /** Returns a refusal, or null when it is done. */
  onConfirm: () => Promise<Message | null>; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<Message | null>(null);
  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    if (element && !element.open) element.showModal();
    return () => {
      element?.close();
      // The button that opened it is gone when its date was cancelled.
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
      else document.querySelector("h1")?.focus();
    };
  }, []);
  const confirm = async () => {
    setBusy(true);
    setRefusal(null);
    const problem = await onConfirm();
    setBusy(false);
    setRefusal(problem);
  };
  return (
    <dialog ref={dialog} aria-labelledby={id} onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
      <form noValidate onSubmit={(event) => { event.preventDefault(); if (!busy) void confirm(); }}>
        <h2 id={id}>{title}</h2>
        {children}
        <Alert message={refusal} />
        <div className="actions">
          <Button look="line" onClick={busy ? undefined : onClose}>{keep}</Button>
          <Button type="submit" busy={busy}>{action}</Button>
        </div>
      </form>
    </dialog>
  );
}

/** Moves to the first field with a problem, after the problems are on the page. */
export const focusFirstProblem = (form: HTMLElement | null) =>
  requestAnimationFrame(() => form?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());

export function useWide(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = () => setMatches(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}
