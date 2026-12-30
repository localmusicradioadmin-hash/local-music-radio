"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";

import {
  onAuthStateChanged,
  type User,
} from "firebase/auth";

import { doc, getDoc } from "firebase/firestore";

import { auth, db } from "../../../lib/firebase";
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

  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  // CHECK ADMINISTRATOR ACCESS

  useEffect(() => {
    let active = true;
    let version = 0;

    const unsubscribe = onAuthStateChanged(
      auth,
      async (currentUser) => {
        const currentVersion = ++version;

        if (!active) return;

        setUser(currentUser);
        setIsAdmin(false);

        if (!currentUser) return;

        try {
          const token = await currentUser.getIdTokenResult(true);

          if (active && currentVersion === version) {
            setIsAdmin(token.claims.admin === true);
          }
        } catch (error) {
          console.error(
            "Unable to verify administrator access:",
            error
          );

          if (active && currentVersion === version) {
            setIsAdmin(false);
          }
        }
      }
    );

    return () => {
      active = false;
      version++;
      unsubscribe();
    };
  }, []);

  // LOAD ARTIST INFORMATION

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
          if (active) {
            setError("Artist not found.");
          }
          return;
        }

        const data = snapshot.data();

        if (data.published !== true && !isAdmin) {
          if (active) {
            setError("Artist not available.");
          }
          return;
        }

        if (active) {
          setArtist({
            name: String(data.name || ""),
            city: String(data.city || ""),
            biography: String(data.biography || ""),
            image: String(data.image || ""),
          });
        }
      } catch (error) {
        console.error(
          "Unable to load artist profile:",
          error
        );

        if (active) {
          setError("Unable to load artist profile.");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadArtist();

    return () => {
      active = false;
    };
  }, [slug, isAdmin]);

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
      {/* ARTIST PROFILE */}

      <section className="mt-10 rounded-2xl bg-gray-900 p-8">

        <div className="grid items-center gap-8 md:grid-cols-2">

          {/* ARTIST IMAGE */}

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

          {/* ARTIST INFORMATION */}

          <div>
            <p className="font-bold text-red-500">
              MONROE LOCAL MUSIC RADIO ARTIST
            </p>

            <h1 className="mt-3 text-4xl font-bold">
              {artist.name}
            </h1>

            {artist.city && (
              <p className="mt-3 text-gray-400">
                📍 {artist.city}
              </p>
            )}

            <h2 className="mt-8 text-xl font-bold">
              About the Artist
            </h2>

            <p className="mt-3 whitespace-pre-line leading-7 text-gray-300">
              {artist.biography ||
                "Artist biography coming soon."}
            </p>

            {/* ADMINISTRATOR CONTROLS */}

            {user && isAdmin && (
              <div className="mt-8 rounded-xl border border-red-900 bg-black p-5">

                <p className="mb-4 text-sm font-bold text-red-400">
                  ADMINISTRATOR CONTROLS
                </p>

                <div className="flex flex-wrap gap-3">

                  <Link
                    href={`/admin/artists?edit=${encodeURIComponent(
                      slug
                    )}`}
                    className="rounded-lg bg-red-600 px-4 py-3 text-sm font-bold hover:bg-red-700"
                  >
                    ✏️ EDIT ARTIST
                  </Link>

                  <Link
                    href="/admin/releases"
                    className="rounded-lg bg-gray-700 px-4 py-3 text-sm font-bold hover:bg-gray-600"
                  >
                    💿 MANAGE RELEASES
                  </Link>

                  <Link
                    href="/admin/songs"
                    className="rounded-lg bg-gray-700 px-4 py-3 text-sm font-bold hover:bg-gray-600"
                  >
                    🎵 UPLOAD SONGS
                  </Link>

                </div>

              </div>
            )}
          </div>

        </div>

      </section>

      {/* EXISTING ARTIST RELEASES */}

      <ArtistReleases artistId={slug} />

      {/* ARTIST PROMOTIONS */}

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