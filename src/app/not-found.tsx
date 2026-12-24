import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="mt-2 text-slate-600">It may not exist, or you may not have access to it.</p>
      <Link href="/" className="mt-4 inline-block font-medium text-emerald-800 underline">Go to your portal</Link>
    </main>
  );
}
