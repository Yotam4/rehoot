"use client";
import Link from "next/link";
import { useEffect } from "react";
import { usePathname } from "next/navigation";

const NAV = [
  { href: "/", label: "לוח", icon: <><path d="M4 5h16v14H4z" /><path d="M4 10h16M10 10v9" /></> },
  { href: "/pickup", label: "סבב איסוף", icon: <><path d="M3 16V8h11v8M14 11h4l3 3v2h-7" /><circle cx="7" cy="17" r="2" /><circle cx="17" cy="17" r="2" /></> },
  { href: "/owner", label: "ניהול", icon: <><circle cx="12" cy="8" r="4" /><path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>, ownerOnly: true },
];

// The last answer a loaded screen gave. A loading shell has no data, so it reuses it and the owner's
// tab doesn't vanish and come back on every tap. Lives only in this tab's memory: a fresh load starts
// from false, which is also what the server renders, so hydration matches.
let lastIsOwner = false;

export function BottomNav({ isOwner }: { isOwner?: boolean }) {
  const path = usePathname();
  useEffect(() => {
    if (isOwner !== undefined) lastIsOwner = isOwner;
  }, [isOwner]);
  const owner = isOwner ?? lastIsOwner;
  return (
    <nav className="nav" aria-label="ניווט" data-behind-sheet="">
      {NAV.filter((n) => !n.ownerOnly || owner).map((n) => (
        <Link key={n.href} href={n.href} aria-current={path === n.href ? "page" : undefined}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
            {n.icon}
          </svg>
          {n.label}
        </Link>
      ))}
    </nav>
  );
}
