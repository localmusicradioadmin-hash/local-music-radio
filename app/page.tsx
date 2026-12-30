import { Suspense } from "react";
import Link from "next/link";

import { cookies } from "next/headers";
import { getAuth } from "firebase-admin/auth";

import adminApp from "../lib/firebase-admin";
import HomeContent from "./HomeContent";

// SERVER-SIDE AUTHENTICATION
export const instant = false;

// ENTRANCE SCREEN FOR VISITORS
function WelcomeScreen() {
  return (
    <main className="flex min-h-[80vh] items-center justify-center bg-black p-6 text-white">

      <section className="w-full max-w-lg rounded-2xl border border-gray-800 bg-gray-950 p-8 text-center">

        {/* STATION BRANDING */}

        <p className="text-3xl font-black tracking-widest text-white">
          MONROE
        </p>

        <h1 className="mt-2 text-3xl font-black text-red-500">
          LOCAL MUSIC RADIO
        </h1>

        <p className="mt-4 text-gray-400">
          Your Music. Your Artists. Your Station.
        </p>

        {/* ACCOUNT BUTTONS */}

        <div className="mt-10 space-y-4">

          <Link
            href="/register"
            className="block rounded-xl bg-red-600 px-6 py-4 font-bold text-white transition hover:bg-red-700"
          >
            CREATE ACCOUNT
          </Link>

          <Link
            href="/login"
            className="block rounded-xl border border-gray-600 bg-gray-800 px-6 py-4 font-bold text-white transition hover:bg-gray-700"
          >
            SIGN IN
          </Link>

        </div>

      </section>

    </main>
  );
}

// VERIFY LISTENER SESSION
async function ProtectedHomepage() {
  const cookieStore = await cookies();

  const session = cookieStore.get("lmr_session")?.value;

  // NO SESSION: SHOW ENTRANCE SCREEN
  if (!session) {
    return <WelcomeScreen />;
  }

  // VERIFY FIREBASE SESSION
  try {
    await getAuth(adminApp).verifySessionCookie(
      session,
      true
    );
  } catch {
    // INVALID OR EXPIRED SESSION
    return <WelcomeScreen />;
  }

  // AUTHENTICATED LISTENER: SHOW WEBSITE
  return <HomeContent />;
}

// HOMEPAGE
export default function HomePage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-[70vh] items-center justify-center bg-black text-white">

          <p className="text-gray-400">
            Checking your account...
          </p>

        </main>
      }
    >
      <ProtectedHomepage />
    </Suspense>
  );
}