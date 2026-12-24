import { LoginForm } from "./form";

export default function LoginPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-12">
      <h1 className="text-2xl font-semibold">Prudent Monitoring</h1>
      <p className="mb-6 mt-1 text-slate-600">Sign in to your portal</p>
      <LoginForm />
    </main>
  );
}
