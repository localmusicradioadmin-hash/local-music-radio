"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import {
  onAuthStateChanged,
  type User,
} from "firebase/auth";

import { auth } from "../lib/firebase";

type AuthGateProps = {
  children: React.ReactNode;
};

export default function AuthGate({
  children,
}: AuthGateProps) {
  const pathname = usePathname();

  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (currentUser) => {
        setUser(currentUser);
        setChecking(false);
      }
    );

    return () => unsubscribe();
  }, []);

  // ALLOW LOGIN AND REGISTRATION

  const publicPages = [
    "/login",
    "/register",
  ];

  const isPublicPage = publicPages.some(
    (page) =>
      pathname === page ||
      pathname.startsWith(`${page}/`)
  );

  if (isPublicPage) {
    return <>{children}</>;
  }

  // CHECK AUTHENTICATION

  if (checking) {
    return (
      <main className="flex min-h-[70vh] items-center justify-center bg-black p-6 text-white">
        <p className="text-gray-400">
          Checking your account...
        </p>
      </main>
    );
  }

  // BLOCK UNAUTHENTICATED VISITORS

  if (!user) {
    return (
      <main className="flex min-h-[80vh] items-center justify-center bg-black p-6 text-white">

        <section className="w-full max-w-lg rounded-2xl border border-gray-800 bg-gray-950 p-8 text-center">

          <p className="text-2xl font-black tracking-widest text-white">
            MONROE
          </p>

          <h1 className="mt-2 text-3xl font-black text-red-500">
            LOCAL MUSIC RADIO
          </h1>

          <p className="mt-4 text-gray-400">
            Your Music. Your Artists. Your Station.
          </p>

          <div className="my-8 border-t border-gray-800" />

          <h2 className="text-2xl font-bold">
            WELCOME TO LOCAL MUSIC RADIO
          </h2>

          <p className="mt-4 leading-7 text-gray-400">
            Join LOCAL MUSIC RADIO to discover
            independent artists, listen to live radio,
            and save your favorite music.
          </p>

          <p className="mt-5 text-sm font-semibold text-red-400">
            AN ACCOUNT IS REQUIRED TO ENTER
          </p>

          <div className="mt-8 space-y-4">

            <Link
              href="/register"
              className="block rounded-xl bg-red-600 px-6 py-4 font-bold text-white hover:bg-red-700"
            >
              CREATE ACCOUNT
            </Link>

            <Link
              href="/login"
              className="block rounded-xl border border-gray-600 bg-gray-800 px-6 py-4 font-bold text-white hover:bg-gray-700"
            >
              SIGN IN
            </Link>

          </div>

          <p className="mt-8 text-xs text-gray-500">
            One account. Every city. Your music.
          </p>

        </section>

      </main>
    );
  }

  // AUTHENTICATED LISTENER

  return <>{children}</>;
}