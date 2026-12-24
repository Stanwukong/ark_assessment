"use client";

import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <h1 className="text-2xl font-semibold">This page could not load</h1>
      <p className="mt-2 text-slate-600">Your data has not been changed. Try again, or come back shortly.</p>
      <button onClick={() => retry()} className="mt-4 rounded-md bg-emerald-800 px-4 py-2 font-medium text-white">Try again</button>
    </main>
  );
}
