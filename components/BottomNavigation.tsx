"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";

import { auth } from "../lib/firebase";

const tabs = [
  {
    label: "HOME",
    href: "/",
    icon: "🏠",
  },
  {
    label: "ARTISTS",
    href: "/artists",
    icon: "🎤",
  },
  {
    label: "INBOX",
    href: "/inbox",
    icon: "💬",
  },
  {
    label: "MY LIBRARY",
    href: "/my-music",
    icon: "❤️",
  },
  {
    label: "PROFILE",
    href: "/profile",
    icon: "👤",
  },
];

function BottomNavigationContent() {
  const pathname = usePathname();

  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (user) => {
        setSignedIn(Boolean(user));
      }
    );

    return () => unsubscribe();
  }, []);

  if (!signedIn) {
    return null;
  }

  return (
    <nav
      aria-label="Bottom navigation"
      className="fixed inset-x-0 bottom-0 z-[80] border-t border-gray-700 bg-[#111111] text-white shadow-2xl"
      style={{
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }}
    >
      <div className="grid grid-cols-5">

        {tabs.map((tab) => {
          const active =
            tab.href === "/"
              ? pathname === "/"
              : pathname === tab.href ||
                pathname.startsWith(`${tab.href}/`);

          return (
            <Link
              key={tab.label}
              href={tab.href}
              prefetch={false}
              aria-current={active ? "page" : undefined}
              className={`flex min-w-0 flex-col items-center justify-center gap-1 px-1 py-3 transition-colors ${
                active
                  ? "text-red-500"
                  : "text-gray-400 hover:text-white"
              }`}
            >
              <span
                aria-hidden="true"
                className="flex h-9 items-center justify-center text-[29px] leading-none"
              >
                {tab.icon}
              </span>

              <span className="text-[10px] font-black tracking-wide sm:text-xs">
                {tab.label}
              </span>
            </Link>
          );
        })}

      </div>
    </nav>
  );
}

export default function BottomNavigation() {
  return (
    <Suspense fallback={null}>
      <BottomNavigationContent />
    </Suspense>
  );
}