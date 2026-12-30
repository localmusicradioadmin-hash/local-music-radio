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

type Artist = {
  id: string;
  name: string;
  city: string;
  image: string;
};

export default function ArtistsPage() {
  const [artists, setArtists] = useState<Artist[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadArtists() {
      try {
        const artistsQuery = query(
          collection(db, "artists"),
          where("published", "==", true)
        );

        const snapshot = await getDocs(artistsQuery);

        const list: Artist[] = snapshot.docs.map((item) => {
          const data = item.data();

          return {
            id: item.id,
            name: data.name || "",
            city: data.city || "",
            image: data.image || "",
          };
        });

        list.sort((a, b) => a.name.localeCompare(b.name));

        if (active) setArtists(list);
      } catch (error) {
        console.error(error);

        if (active) {
          setError("Unable to load artists.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadArtists();

    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="min-h-screen bg-black p-6 text-white md:p-10">
      <div className="mx-auto max-w-7xl">

        <header className="mb-10">
          <Link href="/" className="text-red-500">
            ← Back to Home
          </Link>

          <h1 className="mt-6 text-4xl font-bold">
            LOCAL MUSIC RADIO
          </h1>

          <p className="mt-3 text-gray-400">
            Discover independent artists representing your city.
          </p>
        </header>

        <h2 className="mb-6 text-3xl font-bold text-red-500">
          LOCAL ARTISTS
        </h2>

        {loading && <p>Loading artists...</p>}

        {error && <p className="text-red-400">{error}</p>}

        {!loading && !error && artists.length === 0 && (
          <p className="text-gray-400">
            No published artists available yet.
          </p>
        )}

        {!loading && !error && (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {artists.map((artist) => (
              <article
                key={artist.id}
                className="overflow-hidden rounded-xl bg-gray-900"
              >
                <div className="flex h-64 items-center justify-center bg-gray-800 p-3">
                  {artist.image ? (
                    <img
                      src={artist.image}
                      alt={`${artist.name} artwork`}
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-6xl">🎤</span>
                  )}
                </div>

                <div className="p-5">
                  <h3 className="text-xl font-bold">
                    {artist.name}
                  </h3>

                  <p className="mt-2 text-sm text-gray-400">
                    📍 {artist.city}
                  </p>

                  <Link
                    href={`/artists/${artist.id}`}
                    className="mt-5 inline-block rounded-lg bg-red-600 px-5 py-3 font-bold"
                  >
                    VIEW ARTIST PROFILE
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}

        <footer className="mt-16 border-t border-gray-800 pt-6 text-center">
          <p className="text-sm text-gray-500">
            LOCAL MUSIC RADIO
          </p>
          <p className="mt-2 text-xs text-gray-600">
            Your Music. Your Artists. Your Station.
          </p>
        </footer>
      </div>
    </main>
  );
}