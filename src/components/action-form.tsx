"use client";

import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import type { ActionState } from "@/lib/action";
import { primaryButton, secondaryButton } from "./ui";

type Submit = { label: string; intent?: string };

/**
 * Submits to a server action and shows the outcome. It avoids React's `action` prop
 * because that clears the fields even when the server rejects them.
 */
export function ActionForm({ action, submit, compact, keepValues, children }: {
  action: (form: FormData) => Promise<ActionState>;
  submit: string | Submit[];
  compact?: boolean;
  keepValues?: boolean;
  children?: ReactNode;
}) {
  const [state, setState] = useState<ActionState>({});
  const [pending, start] = useTransition();
  const buttons: Submit[] = typeof submit === "string" ? [{ label: submit }] : submit;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form, (event.nativeEvent as SubmitEvent).submitter);
    setState({});
    start(async () => {
      const result = await action(data);
      if (result?.ok && !keepValues) form.reset();
      setState(result ?? {});
    });
  }

  return (
    <form onSubmit={onSubmit} className={compact ? "inline-block" : "space-y-4"}>
      {children}
      <div className="flex flex-wrap items-center gap-3">
        {buttons.map((button, index) => (
          <button
            key={button.label} disabled={pending} name="intent" value={button.intent ?? "save"}
            className={compact || index > 0 ? secondaryButton : primaryButton}
          >
            {button.label}
          </button>
        ))}
        <span aria-live="polite" className="text-sm">
          {pending && <span className="text-slate-600">Saving…</span>}
          {state.error && <span className="text-red-700">{state.error}</span>}
          {state.ok && <span className="text-emerald-800">{state.ok}</span>}
        </span>
      </div>
    </form>
  );
}
