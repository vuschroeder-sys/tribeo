import { type ComponentProps, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { letter } from "./letter.ts";
import type { Ground, InterfaceLanguage, ReportLine, Statement } from "./data/api.ts";
import { dayOf, shortDay, timeOf } from "./dates.ts";
import { reasonName } from "./lists.ts";
import { to } from "./router.ts";

export const moment = (iso: string) => `${shortDay(dayOf(iso))}, ${timeOf(iso)}`;

/** The title of a page. It takes the focus when the page opens, so that keyboard and screen reader start there. */
export function PageTitle({ children, back }: { children: string; back?: { href: string; label: string } | undefined }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = `${children} · Tribeo Admin Console`;
    window.scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
  }, [children]);
  return (
    <>
      {back && <a className="back" href={back.href}>← {back.label}</a>}
      <h1 ref={title} tabIndex={-1}>{children}</h1>
    </>
  );
}

/** `danger` is red and only for deleting. */
export function Button({ look = "main", busy = false, className = "", children, onClick, ...rest }: ComponentProps<"button"> & { look?: "main" | "line" | "plain" | "danger"; busy?: boolean }) {
  // Stays focusable while busy; a disabled button would lose the focus.
  return (
    <button type="button" {...rest} className={`button ${look} ${className}`} aria-disabled={busy || undefined} onClick={busy ? (event) => event.preventDefault() : onClick}>
      {busy ? "One moment …" : children}
    </button>
  );
}

export const Alert = ({ children }: { children: ReactNode }) => (children ? <p className="refusal" role="alert">{children}</p> : null);
/** While an answer is on its way, or when it was refused. */
export const Waiting = ({ refusal }: { refusal: string | null }) => (refusal ? <><PageTitle>Not found</PageTitle><p>{refusal}</p></> : <p role="status">Loading …</p>);

interface TextFieldProps extends Pick<ComponentProps<"input">, "type" | "autoComplete" | "inputMode" | "maxLength"> {
  label: string; hint?: ReactNode; problem?: string | undefined; value: string; onText: (text: string) => void; rows?: number; maxLetters?: number; className?: string;
}
export function TextField({ label, hint, problem, value, onText, rows, maxLetters, className = "", ...rest }: TextFieldProps) {
  const id = useId();
  const used = value.trim().length;
  const parts = {
    id, value, "aria-required": true, "aria-invalid": problem ? true : undefined,
    "aria-describedby": [hint && `${id}-hint`, maxLetters && `${id}-counter`, problem && `${id}-problem`].filter(Boolean).join(" ") || undefined,
  } as const;
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{label}</label>
      {hint && <p className="hint" id={`${id}-hint`}>{hint}</p>}
      {rows ? <textarea {...parts} rows={rows} onChange={(event) => onText(event.target.value)} /> : <input type="text" {...rest} {...parts} onChange={(event) => onText(event.target.value)} />}
      {maxLetters && <p className={used > maxLetters ? "counter over" : "counter"} id={`${id}-counter`}>{used > maxLetters ? `${used - maxLetters} characters too many, at most ${maxLetters}` : `${used} of ${maxLetters} characters`}</p>}
      {problem && <p className="problem" id={`${id}-problem`}>{problem}</p>}
    </div>
  );
}

export function Tick({ label, problem, value, onTick }: { label: string; problem?: string | undefined; value: boolean; onTick: (value: boolean) => void }) {
  const id = useId();
  return (
    <div className="field">
      <label className="tick">
        <input type="checkbox" checked={value} aria-required aria-invalid={problem ? true : undefined} aria-describedby={problem && `${id}-problem`} onChange={(event) => onTick(event.target.checked)} />
        <span>{label}</span>
      </label>
      {problem && <p className="problem" id={`${id}-problem`}>{problem}</p>}
    </div>
  );
}

/** Asks before something that cannot be undone. The browser keeps the focus inside and closes it on Escape. */
export function Confirm({ title, children, action, danger = false, onConfirm, onClose }: {
  title: string; children: ReactNode; action: string; danger?: boolean;
  /** Returns a refusal, or null when it is done. */
  onConfirm: () => Promise<string | null>; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    if (element && !element.open) element.showModal();
    return () => {
      element?.close();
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
      <h2 id={id}>{title}</h2>
      {children}
      <Alert>{refusal}</Alert>
      <div className="actions">
        <Button look="line" onClick={busy ? undefined : onClose}>Go back</Button>
        <Button look={danger ? "danger" : "main"} busy={busy} onClick={confirm}>{action}</Button>
      </div>
    </dialog>
  );
}

/** Moves to the first field with a problem, after the problems are on the page. */
export const focusFirstProblem = (form: HTMLElement | null) =>
  requestAnimationFrame(() => form?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());

/** A table that becomes a list of blocks on a phone; `data-label` names the cells there. */
export function Table({ caption, heads, rows }: { caption: string; heads: string[]; rows: { key: string; cells: ReactNode[] }[] }) {
  return (
    <table>
      <caption className="unseen">{caption}</caption>
      <thead><tr>{heads.map((head) => <th key={head} scope="col">{head}</th>)}</tr></thead>
      <tbody>{rows.map(({ key, cells }) => <tr key={key}>{cells.map((cell, index) => <td key={heads[index]} data-label={heads[index]}>{cell}</td>)}</tr>)}</tbody>
    </table>
  );
}

/** A picture, or its words when it does not load. */
export function Picture({ url, alt }: { url: string; alt: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  return broken === url ? <p className="no-picture">The picture cannot be shown. It is described as: “{alt}”</p> : <img src={url} alt={alt} onError={() => setBroken(url)} />;
}

export const targetName = ({ target }: ReportLine) => (target.kind === "event" ? target.title : target.name ?? target.email ?? "a deleted Login");

export function ReportTable({ caption, reports }: { caption: string; reports: ReportLine[] }) {
  return (
    <Table caption={caption} heads={["About", "Reason", "Filed", "State"]} rows={reports.map((report) => ({
      key: report.reportId,
      cells: [
        <><a href={to("report", report.reportId)}>{targetName(report)}</a> <span className="kind">{report.target.kind === "event" ? "Event" : "User"}{report.target.isDeleted && ", deleted"}</span></>,
        reasonName[report.reason], <>{moment(report.filedAt)}{report.filedByAdmin && " by an Admin"}</>,
        report.resolvedAt ? `Resolved ${shortDay(dayOf(report.resolvedAt))}` : <strong>Open</strong>,
      ],
    }))} />
  );
}

/** SPEC.md, "What pictures and Event texts may show". */
export const PictureRules = ({ of }: { of: "user" | "event" }) => (
  <p className="hint after">
    <strong>What a picture may show:</strong> people wear at least underwear. {of === "user"
      ? "Only a photo that shows genitals or a sexual act is a ground for deleting the Login. If another photo is not allowed, remove only the photo."
      : "A sexy picture is fine within that, for example for a sex-positive party. If the picture or a text is not allowed, delete the Event."}
  </p>
);

/** A Statement of Reasons as the person reads it, or in English for an Admin. */
export function StatementText({ facts, ruleBroken, howToContest, what, ground, decidedAt, language = "en" }: Statement & { what: string; ground: Ground | null; decidedAt: string; language?: InterfaceLanguage }) {
  const words = letter[language];
  return (
    <dl className="facts" lang={language}>
      <dt>{words.what}</dt><dd>{what}</dd>
      {ground && <><dt>{words.ground}</dt><dd>{words.grounds[ground]}</dd></>}
      <dt>{words.found}</dt><dd className="as-typed">{facts || "…"}</dd>
      <dt>{words.rule}</dt><dd className="as-typed">{ruleBroken || "…"}</dd>
      <dt>{words.who}</dt><dd>{words.decided(decidedAt)}</dd>
      <dt>{words.disagree}</dt><dd className="as-typed">{howToContest || "…"}</dd>
    </dl>
  );
}
