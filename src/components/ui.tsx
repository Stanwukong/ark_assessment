import { useId, type ComponentProps, type ReactNode } from "react";
import { label } from "@/lib/format";

export const inputClass =
  "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";
export const primaryButton =
  "rounded-md bg-emerald-800 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-900 disabled:opacity-60";
export const secondaryButton =
  "rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-slate-50 disabled:opacity-60";
export const linkClass = "font-medium text-emerald-800 underline-offset-2 hover:underline";

export function PageTitle({ title, detail, action }: { title: string; detail?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold">{title}</h1>
        {detail && <div className="mt-1 text-sm text-slate-600">{detail}</div>}
      </div>
      {action}
    </div>
  );
}

export function Card({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mb-6 rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
      {title && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stats({ items }: { items: { label: string; value: ReactNode; detail?: ReactNode }[] }) {
  return (
    <dl className={`mb-6 grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 ${items.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-4"}`}>
      {items.map((item) => (
        <div key={item.label} className="bg-white p-4">
          <dt className="text-sm text-slate-600">{item.label}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">{item.value}</dd>
          {item.detail && <dd className="mt-0.5 text-xs text-slate-600">{item.detail}</dd>}
        </div>
      ))}
    </dl>
  );
}

const tones: Record<string, string> = {
  critical: "bg-red-700 text-white", high: "bg-red-100 text-red-900", defaulted: "bg-red-100 text-red-900",
  missed: "bg-red-100 text-red-900", overdue: "bg-red-100 text-red-900",
  medium: "bg-amber-100 text-amber-900", draft: "bg-amber-100 text-amber-900", open: "bg-amber-100 text-amber-900",
  verified: "bg-sky-100 text-sky-900", acknowledged: "bg-sky-100 text-sky-900", in_progress: "bg-sky-100 text-sky-900",
  published: "bg-emerald-100 text-emerald-900", active: "bg-emerald-100 text-emerald-900",
  achieved: "bg-emerald-100 text-emerald-900", done: "bg-emerald-100 text-emerald-900",
  resolved: "bg-emerald-100 text-emerald-900",
  live: "bg-emerald-100 text-emerald-900", manual: "bg-sky-100 text-sky-900",
  simulated: "bg-amber-100 text-amber-900", stale: "bg-red-100 text-red-900",
};

/** `value` sets the colour. `text` replaces the wording. */
export function Badge({ value, text }: { value: string; text?: string }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded px-2 py-0.5 text-xs font-medium ${tones[value] ?? "bg-slate-100 text-slate-800"}`}>
      {text ?? label(value)}
    </span>
  );
}

/** Columns starting with "#" hold numbers and align right. */
export function Table({ columns, children, empty }: { columns: string[]; children: ReactNode[]; empty: string }) {
  if (children.length === 0) return <p className="text-sm text-slate-600">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm [&_td]:py-2.5 [&_td]:pr-4 [&_td]:align-top [&_th]:pb-2 [&_th]:pr-4">
        <thead>
          <tr className="border-b border-slate-200 text-slate-600">
            {columns.map((column) => (
              <th key={column} scope="col" className={`font-medium ${column.startsWith("#") ? "text-right" : ""}`}>
                {column.replace("#", "")}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

export const Num = ({ children }: { children: ReactNode }) => (
  <td className="whitespace-nowrap text-right tabular-nums">{children}</td>
);

export function Field({ label: name, hint, wide, ...input }: { label: string; hint?: string; wide?: boolean } & ComponentProps<"input">) {
  const hintId = useId();
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <label className="block text-sm font-medium">
        {name}
        <input {...input} aria-describedby={hint ? hintId : undefined} className={inputClass} />
      </label>
      {hint && <p id={hintId} className="mt-1 text-xs text-slate-600">{hint}</p>}
    </div>
  );
}

export function TextArea({ label: name, ...input }: { label: string } & ComponentProps<"textarea">) {
  return (
    <label className="block text-sm font-medium sm:col-span-2">
      {name}
      <textarea rows={3} {...input} className={inputClass} />
    </label>
  );
}

type Option = { value: string; label: string };
export const options = (values: readonly string[]): Option[] => values.map((value) => ({ value, label: label(value) }));

export function Select({ label: name, choices, placeholder, wide, ...input }: { label: string; choices: Option[]; placeholder?: string; wide?: boolean } & ComponentProps<"select">) {
  return (
    <label className={`block text-sm font-medium ${wide ? "sm:col-span-2" : ""}`}>
      {name}
      <select {...input} className={inputClass}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
      </select>
    </label>
  );
}

export const FormGrid = ({ children }: { children: ReactNode }) => (
  <div className="grid gap-4 sm:grid-cols-2">{children}</div>
);

/** A form kept out of the way until it is needed. */
export function Disclosure({ summary, children }: { summary: string; children: ReactNode }) {
  return (
    <details className="mt-3 border-t border-slate-100 pt-3">
      <summary className="cursor-pointer text-sm font-medium text-emerald-800">{summary}</summary>
      <div className="mt-3 max-w-2xl">{children}</div>
    </details>
  );
}
