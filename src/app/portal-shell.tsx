import type { ReactNode } from "react";
import { signOut } from "@/app/login/actions";

export function PortalShell({ title, user, children }: { title: string; user: string; children?: ReactNode }) {
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-8">
        <p className="font-semibold">Prudent Monitoring</p>
        <form action={signOut} className="flex items-center gap-3 text-sm">
          <span>{user}</span>
          <button className="rounded-md border border-slate-300 px-3 py-1 hover:bg-slate-50">Sign out</button>
        </form>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-8">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {children}
      </main>
    </>
  );
}
