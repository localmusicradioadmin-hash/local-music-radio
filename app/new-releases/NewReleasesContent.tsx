"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import {
  collection,
  getDocs,
  query,
  where,
} from "firebase/firestore";

import { db } from "../../lib/firebase";

type Release = {
  id: string;
  artistId: string;
  title: string;
  type: string;
  releaseDate: string;
  artwork: string;
};

const NEW_RELEASE_DAYS = 30;

function isWithin30Days(releaseDate: string): boolean {
  if (!releaseDate) return false;

  // Treat YYYY-MM-DD dates as local calendar dates.
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(
    releaseDate.trim()
  );

  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);

  const date = new Date(year, month, day);

  // Reject invalid calendar dates.
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month ||
    date.getDate() !== day
  ) {
    return false;
  }

  const today = new Date();

  // Compare calendar days rather than hours.
  const releaseDay = Date.UTC(year, month, day);

  const todayDay = Date.UTC(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );

  const daysOld = Math.floor(
    (todayDay - releaseDay) / 86400000
  );

  return daysOld >= 0 && daysOld < NEW_RELEASE_DAYS;
}

export default function NewReleasesPage() {
  const [releases, setReleases] = useState<Release[]>([]);
  const [artists, setArtists] = useState<Record<string, string>>({});

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadReleases() {
      setLoading(true);
      setError("");

      try {
        const releasesQuery = query(
          collection(db, "releases"),
          where("published", "==", true)
        );

        const artistsQuery = query(
          collection(db, "artists"),
          where("published", "==", true)
        );

        const [releaseSnapshot, artistSnapshot] =
          await Promise.all([
            getDocs(releasesQuery),
            getDocs(artistsQuery),
          ]);

        // BUILD ARTIST NAME LOOKUP
        const artistMap: Record<string, string> = {};

        artistSnapshot.docs.forEach((item) => {
          const data = item.data();

          artistMap[item.id] = String(
            data.name || "Local Artist"
          );
        });

        // FILTER RELEASES TO LAST 30 DAYS
        const releaseList: Release[] = releaseSnapshot.docs
          .map((item) => {
            const data = item.data();

            return {
              id: item.id,
              artistId: String(data.artistId || ""),
              title: String(data.title || ""),
              type: String(data.type || ""),
              releaseDate: String(data.releaseDate || ""),
              artwork: String(data.artwork || ""),
            };
          })
          .filter((release) => {
            const type = release.type.toLowerCase();

            return (
              (type === "single" || type === "album") &&
              Boolean(artistMap[release.artistId]) &&
              isWithin30Days(release.releaseDate)
            );
          });

        // NEWEST RELEASES FIRST
        releaseList.sort((a, b) =>
          b.releaseDate.localeCompare(a.releaseDate)
        );

        if (active) {
          setArtists(artistMap);
          setReleases(releaseList);
        }
      } catch (err) {
        console.error("Unable to load new releases:", err);

        if (active) {
          setError("Unable to load new releases.");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadReleases();

    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="min-h-screen bg-black p-6 text-white md:p-10">

      <div className="mx-auto max-w-7xl">

        {/* PAGE HEADER */}
        <header className="mb-10">

          <Link
            href="/"
            className="font-semibold text-red-500 hover:text-red-400"
          >
            ← BACK TO HOME
          </Link>

          <h1 className="mt-8 text-4xl font-bold">
            NEW RELEASES
          </h1>

          <p className="mt-3 text-gray-400">
            Singles and albums released within the last 30 days.
          </p>

        </header>

        {/* LOADING */}
        {loading && (
          <p className="text-gray-400">
            Loading new releases...
          </p>
        )}

        {/* ERROR */}
        {error && (
          <p className="text-red-400">
            {error}
          </p>
        )}

        {/* NO RELEASES */}
        {!loading && !error && releases.length === 0 && (
          <p className="rounded-xl bg-gray-900 p-6 text-gray-400">
            No singles or albums released in the last 30 days.
          </p>
        )}

        {/* RELEASE GRID */}
        {!loading && !error && releases.length > 0 && (

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">

            {releases.map((release) => (

              <Link
                key={release.id}
                href={`/artists/${release.artistId}`}
                className="overflow-hidden rounded-xl bg-gray-900 transition hover:bg-gray-800"
              >

                {/* RELEASE ARTWORK */}
                <div className="flex h-64 items-center justify-center bg-gray-800 p-4">

                  {release.artwork ? (
                    <img
                      src={release.artwork}
                      alt={`${release.title} cover artwork`}
                      className="max-h-full max-w-full rounded-lg object-contain"
                    />
                  ) : (
                    <span className="text-6xl">💿</span>
                  )}

                </div>

                {/* RELEASE DETAILS */}
                <div className="p-5">

                  <p className="text-sm font-bold text-red-400">
                    {release.type.toUpperCase()}
                  </p>

                  <h2 className="mt-3 text-xl font-bold">
                    {release.title}
                  </h2>

                  <p className="mt-2 text-gray-300">
                    {artists[release.artistId] || "Local Artist"}
                  </p>

                  {release.releaseDate && (
                    <p className="mt-2 text-sm text-gray-500">
                      Released: {release.releaseDate}
                    </p>
                  )}

                </div>

              </Link>

            ))}

          </div>

        )}

      </div>

    </main>
  );
}