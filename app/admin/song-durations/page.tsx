import Link from "next/link";
import SongDurationUpdater from "../../../components/SongDurationUpdater";

export default function SongDurationsPage() {
  return (
    <main className="min-h-screen bg-black p-6 text-white md:p-10">
      <div className="mx-auto max-w-5xl">

        <header className="mb-10">
          <Link
            href="/admin"
            className="text-red-500 hover:underline"
          >
            ← Back to Control Center
          </Link>

          <h1 className="mt-6 text-4xl font-bold">
            SONG DURATION MANAGER
          </h1>

          <p className="mt-3 text-gray-400">
            LOCAL MUSIC RADIO • MUSIC LIBRARY
          </p>
        </header>

        <SongDurationUpdater />

      </div>
    </main>
  );
}