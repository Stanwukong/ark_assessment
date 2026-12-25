import { demoAccounts, demoPassword } from "@/lib/demo";
import { signInDemo } from "./actions";
import { LoginForm } from "./form";

// The demo setting is read when the page is requested, not when the app is built.
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { demo } = await searchParams;
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-12">
      <h1 className="text-2xl font-semibold">Prudent Monitoring</h1>
      <p className="mb-6 mt-1 text-slate-600">Sign in to your portal</p>
      <LoginForm />
      {demoPassword() && (
        <section className="mt-8 border-t border-slate-200 pt-6">
          <h2 className="font-semibold">Try the demo</h2>
          <p className="mb-3 mt-1 text-sm text-slate-600">All businesses and records are fictional.</p>
          {demo === "failed" && <p role="alert" className="mb-3 text-sm text-red-700">Demo sign-in is unavailable right now. Try again shortly.</p>}
          <form action={signInDemo} className="space-y-2">
            {demoAccounts.map((account) => (
              <button
                key={account.user} name="user" value={account.user}
                className="flex w-full flex-wrap items-baseline justify-between gap-x-3 rounded-md border border-slate-300 bg-white px-3 py-2 text-left text-sm hover:bg-slate-50"
              >
                <span className="font-medium">{account.name}</span>
                <span className="text-xs text-slate-600">{account.detail}</span>
              </button>
            ))}
          </form>
        </section>
      )}
    </main>
  );
}
