"use client";

import { use, useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";

import { db } from "../../../lib/firebase";
import ArtistReleases from "../../../components/ArtistReleases";

type Artist = {
  name: string;
  city: string;
  biography: string;
  image: string;
};

export default function ArtistProfileContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = use(params);

  const [artist, setArtist] = useState<Artist | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadArtist() {
      setLoading(true);
      setError("");
      setArtist(null);

      try {
        const artistRef = doc(db, "artists", slug);
        const snapshot = await getDoc(artistRef);

        if (!snapshot.exists()) {
          if (active) setError("Artist not found.");
          return;
        }

        const data = snapshot.data();

        if (data.published !== true) {
          if (active) setError("Artist not available.");
          return;
        }

        if (active) {
          setArtist({
            name: data.name || "",
            city: data.city || "",
            biography: data.biography || "",
            image: data.image || "",
          });
        }
      } catch (error) {
        console.error(error);

        if (active) {
          setError("Unable to load artist profile.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadArtist();

    return () => {
      active = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <p className="mt-10 text-gray-400">
        Loading artist information...
      </p>
    );
  }

  if (error || !artist) {
    return (
      <section className="mt-10 rounded-xl bg-gray-900 p-8">
        <h1 className="text-2xl font-bold text-red-500">
          Artist Unavailable
        </h1>

        <p className="mt-3 text-gray-400">
          {error || "Artist not found."}
        </p>
      </section>
    );
  }

  return (
    <>
      <section className="mt-10 rounded-2xl bg-gray-900 p-8">
        <div className="grid items-center gap-8 md:grid-cols-2">

          <div className="flex min-h-72 items-center justify-center rounded-xl bg-gray-800 p-4">
            {artist.image ? (
              <img
                src={artist.image}
                alt={`${artist.name} artwork`}
                className="max-h-96 max-w-full rounded-lg object-contain"
              />
            ) : (
              <span className="text-7xl">🎤</span>
            )}
          </div>

          <div>
            <p className="font-bold text-red-500">
              LOCAL MUSIC RADIO ARTIST
            </p>

            <h1 className="mt-3 text-4xl font-bold">
              {artist.name}
            </h1>

            <p className="mt-3 text-gray-400">
              📍 {artist.city}
            </p>

            <h2 className="mt-8 text-xl font-bold">
              About the Artist
            </h2>

            <p className="mt-3 whitespace-pre-line leading-7 text-gray-300">
              {artist.biography ||
                "Artist biography coming soon."}
            </p>
          </div>

        </div>
      </section>

      <ArtistReleases artistId={slug} />


      <section className="mt-12 rounded-xl bg-gray-900 p-8">
        <h2 className="text-2xl font-bold text-red-500">
          ARTIST PROMOTIONS
        </h2>

        <p className="mt-4 text-gray-400">
          Upcoming projects, music videos, and release
          announcements will appear here.
        </p>
      </section>
    </>
  );
}