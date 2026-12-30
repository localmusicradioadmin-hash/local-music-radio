import { Suspense } from "react";

import { cookies } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";

import { getAuth } from "firebase-admin/auth";

import adminApp from "../../lib/firebase-admin";
import ProfileContent from "./ProfileContent";

// SERVER-SIDE AUTHENTICATION
export const instant = false;

// VERIFY LISTENER SESSION
async function ProtectedProfile() {

  // WAIT FOR AN ACTUAL WEBSITE REQUEST
  await connection();

  const cookieStore = await cookies();

  const session = cookieStore.get("lmr_session")?.value;

  // NO SESSION: RETURN TO ENTRANCE SCREEN
  if (!session) {
    redirect("/");
  }

  // VERIFY FIREBASE SESSION
  try {
    await getAuth(adminApp).verifySessionCookie(
      session,
      true
    );
  } catch (error) {
    console.error(
      "Profile session verification failed:",
      error
    );

    redirect("/");
  }

  // AUTHENTICATED LISTENER
  return <ProfileContent />;
}

// PROFILE PAGE
export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-[70vh] items-center justify-center bg-black p-6 text-white">

          <p className="text-gray-400">
            Checking your account...
          </p>

        </main>
      }
    >
      <ProtectedProfile />
    </Suspense>
  );
}