import Link from "next/link";
import { Suspense } from "react";

import ArtistProfileContent from "./ArtistProfileContent";

export default function ArtistProfilePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <main className="min-h-screen bg-black p-6 text-white md:p-10">
      <div className="mx-auto max-w-6xl">

        <Link
          href="/artists"
          className="text-red-500 hover:underline"
        >
          ← Back to Artists
        </Link>

        <Suspense
          fallback={
            <div className="mt-10 rounded-xl bg-gray-900 p-8">
              <p className="text-gray-400">
                Loading artist profile...
              </p>
            </div>
          }
        >
          <ArtistProfileContent params={params} />
        </Suspense>

      </div>
    </main>
  );
}