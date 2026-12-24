"use client";

import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import type { ActionState } from "@/lib/action";
import { primaryButton, secondaryButton } from "./ui";

/**
 * Submits to a server action and shows the outcome. It avoids React's `action` prop
 * because that clears the fields even when the server rejects them.
 */
export function ActionForm({ action, submit, compact, keepValues, children }: {
  action: (form: FormData) => Promise<ActionState>;
  submit: string;
  compact?: boolean;
  keepValues?: boolean;
  children?: ReactNode;
}) {
  const [state, setState] = useState<ActionState>({});
  const [pending, start] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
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
        <button disabled={pending} className={compact ? secondaryButton : primaryButton}>{submit}</button>
        <span aria-live="polite" className="text-sm">
          {pending && <span className="text-slate-600">Saving…</span>}
          {state.error && <span className="text-red-700">{state.error}</span>}
          {state.ok && <span className="text-emerald-800">{state.ok}</span>}
        </span>
      </div>
    </form>
  );
}
