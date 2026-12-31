import Link from "next/link";
import { Suspense } from "react";

import { cookies } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getAuth } from "firebase-admin/auth";

import adminApp from "../../../lib/firebase-admin";
import ArtistProfileContent from "./ArtistProfileContent";

export const instant = false;

type ArtistProfileProps = {
  params: Promise<{ slug: string }>;
};

// VERIFY LISTENER SESSION

async function ProtectedArtistProfile({
  params,
}: ArtistProfileProps) {
  await connection();

  const cookieStore = await cookies();

  const session = cookieStore.get("lmr_session")?.value;

  if (!session) {
    redirect("/");
  }

  try {
    await getAuth(adminApp).verifySessionCookie(
      session,
      true
    );
  } catch {
    redirect("/");
  }

  return (
    <main className="min-h-screen bg-black p-6 text-white md:p-10">
      <div className="mx-auto max-w-6xl">

        <Link
          href="/artists"
          className="text-red-500 hover:underline"
        >
          ← Back to Artists
        </Link>

        <ArtistProfileContent params={params} />

      </div>
    </main>
  );
}

// ARTIST PROFILE PAGE

export default function ArtistProfilePage({
  params,
}: ArtistProfileProps) {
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
      <ProtectedArtistProfile params={params} />
    </Suspense>
  );
}