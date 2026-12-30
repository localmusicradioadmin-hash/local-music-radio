"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

import {
  collection,
  getDocs,
  query,
  where,
} from "firebase/firestore";

import { db } from "../lib/firebase";
import SyncedRadioPlayer from "../components/SyncedRadioPlayer";

type Artist = {
  id: string;
  name: string;
  image: string;
  city: string;
};

export default function Home() {
  const [artists, setArtists] = useState<Artist[]>([]);
  const [loadingArtists, setLoadingArtists] = useState(true);
  const [artistError, setArtistError] = useState("");

  const artistScrollRef = useRef<HTMLDivElement>(null);

  // LOAD PUBLISHED ARTISTS FROM FIREBASE

  useEffect(() => {
    let active = true;

    async function loadArtists() {
      setLoadingArtists(true);
      setArtistError("");

      try {
        const artistsQuery = query(
          collection(db, "artists"),
          where("published", "==", true)
        );

        const snapshot = await getDocs(artistsQuery);

        const artistList: Artist[] = snapshot.docs.map((item) => {
          const data = item.data();

          return {
            id: item.id,
            name: String(data.name || ""),
            image: String(data.image || ""),
            city: String(data.city || ""),
          };
        });

        artistList.sort((a, b) =>
          a.name.localeCompare(b.name)
        );

        if (active) {
          setArtists(artistList);
        }
      } catch (error) {
        console.error("Unable to load homepage artists:", error);

        if (active) {
          setArtistError("Unable to load artists.");
        }
      } finally {
        if (active) {
          setLoadingArtists(false);
        }
      }
    }

    void loadArtists();

    return () => {
      active = false;
    };
  }, []);

  // HORIZONTAL ARTIST SCROLLING

  function scrollArtists(direction: "left" | "right") {
    artistScrollRef.current?.scrollBy({
      left: direction === "left" ? -300 : 300,
      behavior: "smooth",
    });
  }

  return (
    <main className="min-h-screen bg-black text-white">

      {/* HOMEPAGE HEADER */}

      <header className="border-b border-red-600 p-6">

        <div className="inline-flex max-w-full flex-col">

          <p className="text-3xl font-bold tracking-[0.15em] text-white">
            MONROE
          </p>

          <h1 className="text-3xl font-bold tracking-normal text-red-500">
            LOCAL MUSIC RADIO
          </h1>

        </div>

        <p className="mt-2 text-gray-400">
          Your Music. Your Artists. Your Station.
        </p>

      </header>

      {/* MAIN NAVIGATION */}

      <nav className="flex flex-wrap gap-6 bg-gray-900 p-5">

        <Link href="/" className="hover:text-red-500">
          HOME
        </Link>

        <a href="#live" className="hover:text-red-500">
          LISTEN LIVE
        </a>

        <Link href="/artists" className="hover:text-red-500">
          ARTISTS
        </Link>

        <Link href="/new-releases" className="hover:text-red-500">
          NEW RELEASES
        </Link>

        <Link href="/my-music" className="hover:text-red-500">
          MY MUSIC
        </Link>

      </nav>

      {/* LIVE RADIO */}

      <section id="live" className="bg-gray-900 p-6 md:p-10">

        <h2 className="mb-6 text-3xl font-bold text-red-500">
          🔴 LISTEN LIVE
        </h2>

        <div className="mb-8 flex gap-4">

          <button
            type="button"
            className="rounded-lg bg-red-600 px-6 py-3 font-bold"
          >
            MONROE, LA
          </button>

        </div>

        {/* SYNCHRONIZED RADIO PLAYER */}

        <div className="rounded-xl bg-black p-6 text-center md:p-10">

          <SyncedRadioPlayer />

        </div>

      </section>

      {/* LOCAL ARTIST LIST */}

      <section id="artists" className="p-6 md:p-10">

        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">

          <div>

            <h2 className="text-3xl font-bold">
              LOCAL ARTIST LIST
            </h2>

            <p className="mt-3 text-gray-400">
              Discover talented artists from Monroe, Louisiana.
            </p>

          </div>

          {/* SCROLL BUTTONS */}

          <div className="flex gap-3">

            <button
              type="button"
              onClick={() => scrollArtists("left")}
              aria-label="Scroll artists left"
              className="rounded-lg bg-gray-800 px-4 py-3 font-bold hover:bg-red-600"
            >
              ←
            </button>

            <button
              type="button"
              onClick={() => scrollArtists("right")}
              aria-label="Scroll artists right"
              className="rounded-lg bg-gray-800 px-4 py-3 font-bold hover:bg-red-600"
            >
              →
            </button>

          </div>

        </div>

        {/* LOADING */}

        {loadingArtists && (
          <p className="text-gray-400">
            Loading artists...
          </p>
        )}

        {/* ERROR */}

        {artistError && (
          <p className="text-red-400">
            {artistError}
          </p>
        )}

        {/* NO ARTISTS */}

        {!loadingArtists && !artistError && artists.length === 0 && (
          <p className="rounded-xl bg-gray-900 p-6 text-gray-400">
            No published artists available yet.
          </p>
        )}

        {/* HORIZONTAL ARTIST GALLERY */}

        {!loadingArtists && !artistError && artists.length > 0 && (

          <div
            ref={artistScrollRef}
            className="flex gap-5 overflow-x-auto scroll-smooth pb-5"
            style={{ scrollbarWidth: "thin" }}
          >

            {artists.map((artist) => (

              <Link
                key={artist.id}
                href={`/artists/${artist.id}`}
                className="w-44 shrink-0 overflow-hidden rounded-xl bg-gray-900 transition hover:bg-gray-800 sm:w-52"
              >

                {/* ARTIST PHOTO */}

                <div className="flex h-44 items-center justify-center bg-gray-800 p-3 sm:h-52">

                  {artist.image ? (
                    <img
                      src={artist.image}
                      alt={`${artist.name} artwork`}
                      className="max-h-full max-w-full rounded-lg object-contain"
                    />
                  ) : (
                    <span className="text-6xl">🎤</span>
                  )}

                </div>

                {/* ARTIST NAME */}

                <div className="p-4 text-center">

                  <h3 className="text-lg font-bold">
                    {artist.name}
                  </h3>

                </div>

              </Link>

            ))}

          </div>

        )}

      </section>

      {/* FOOTER */}

      <footer className="border-t border-gray-800 p-6 text-center">

        <p className="text-gray-500">
          © 2026 LOCAL MUSIC RADIO
        </p>

      </footer>

    </main>
  );
}