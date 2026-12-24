"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function PortalNav({ home, links }: { home: string; links: [href: string, name: string][] }) {
  const path = usePathname();
  return (
    <nav aria-label="Portal" className="flex gap-1 overflow-x-auto px-3 sm:px-7">
      {links.map(([href, name]) => {
        const current = href === home ? path === home : path.startsWith(href);
        return (
          <Link
            key={href} href={href} aria-current={current ? "page" : undefined}
            className={`whitespace-nowrap border-b-2 px-2 py-2.5 text-sm ${current ? "border-emerald-800 font-semibold" : "border-transparent text-slate-600 hover:text-slate-900"}`}
          >
            {name}
          </Link>
        );
      })}
    </nav>
  );
}
