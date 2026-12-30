import { Suspense, type ReactNode } from "react";
import Link from "next/link";

import { cookies } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";

import { getAuth } from "firebase-admin/auth";

import adminApp from "../../lib/firebase-admin";

// ADMINISTRATOR ACCESS PROTECTION
export const instant = false;

type AdminLayoutProps = {
  children: ReactNode;
};

// VERIFY ADMINISTRATOR SESSION
async function ProtectedAdminContent({
  children,
}: AdminLayoutProps) {
  // WAIT FOR A REAL REQUEST
  await connection();

  // READ WEBSITE SESSION
  const cookieStore = await cookies();

  const session = cookieStore.get("lmr_session")?.value;

  // BLOCK SIGNED-OUT VISITORS
  if (!session) {
    redirect("/");
  }

  let isAdmin = false;

  try {
    // VERIFY FIREBASE SESSION
    const decoded = await getAuth(
      adminApp
    ).verifySessionCookie(session, true);

    // CHECK ADMINISTRATOR PERMISSIONS
    isAdmin = decoded.admin === true;
  } catch (error) {
    console.error(
      "Admin session verification failed:",
      error
    );

    redirect("/");
  }

  // BLOCK REGULAR LISTENERS
  if (!isAdmin) {
    return (
      <main className="flex min-h-[80vh] items-center justify-center bg-black p-6 text-white">

        <section className="w-full max-w-lg rounded-2xl border border-red-900 bg-gray-950 p-8 text-center">

          <h1 className="text-3xl font-bold text-red-500">
            ACCESS DENIED
          </h1>

          <p className="mt-5 text-gray-300">
            This area is reserved for LOCAL MUSIC RADIO
            administrators.
          </p>

          <p className="mt-3 text-sm text-gray-400">
            Your account does not have administrator
            permissions.
          </p>

          <Link
            href="/"
            className="mt-8 inline-block rounded-lg bg-red-600 px-6 py-3 font-bold text-white hover:bg-red-700"
          >
            RETURN TO RADIO
          </Link>

        </section>

      </main>
    );
  }

  // VERIFIED ADMINISTRATOR
  return <>{children}</>;
}

// SHARED ADMIN LAYOUT
export default function AdminLayout({
  children,
}: AdminLayoutProps) {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-[70vh] items-center justify-center bg-black p-6 text-white">

          <p className="text-gray-400">
            Verifying administrator access...
          </p>

        </main>
      }
    >
      <ProtectedAdminContent>
        {children}
      </ProtectedAdminContent>
    </Suspense>
  );
}