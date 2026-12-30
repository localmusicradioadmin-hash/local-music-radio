"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";

import {
  onAuthStateChanged,
  type User,
} from "firebase/auth";

import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
} from "firebase/firestore";

import { auth, db } from "../../lib/firebase";

import PersonalMusicPlayer, {
  type PersonalSong,
} from "../../components/PersonalMusicPlayer";

type SongDetails = PersonalSong & {
  onDemandEnabled: boolean;
};

export default function MyMusicPage() {
  const [user, setUser] = useState<User | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);

  const [songs, setSongs] = useState<
    Record<string, SongDetails>
  >({});

  const [loading, setLoading] = useState(true);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [message, setMessage] = useState("");

  // CHECK LISTENER ACCOUNT

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (currentUser) => {
        setUser(currentUser);
        setCheckingAuth(false);
      }
    );

    return () => unsubscribe();
  }, []);

  // WATCH FAVORITED SONGS

  useEffect(() => {
    if (!user) {
      setFavoriteIds([]);
      setSongs({});
      setLoading(false);
      return;
    }

    setLoading(true);

    const favoritesQuery = query(
      collection(
        db,
        "listenerFavorites",
        user.uid,
        "songs"
      ),
      orderBy("createdAt", "desc")
    );

    const unsubscribe = onSnapshot(
      favoritesQuery,
      (snapshot) => {
        setFavoriteIds(
          snapshot.docs.map((item) => item.id)
        );

        setLoading(false);
      },
      (error) => {
        console.error(
          "Music library loading failed:",
          error
        );

        setMessage(
          "Unable to load your music library."
        );

        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user]);

  // LOAD SONG DETAILS

  useEffect(() => {
    if (!user || favoriteIds.length === 0) {
      setSongs({});
      setLoadingDetails(false);
      return;
    }

    let active = true;

    setLoadingDetails(true);

    async function loadSongDetails() {
      try {
        const results = await Promise.all(
          favoriteIds.map(async (songId) => {
            try {
              const snapshot = await getDoc(
                doc(db, "songs", songId)
              );

              if (!snapshot.exists()) return null;

              const data = snapshot.data();

              if (data.published !== true) {
                return null;
              }

              let artistName = "Unknown Artist";
              let artwork = "";

              if (data.artistId) {
                try {
                  const artistSnapshot = await getDoc(
                    doc(
                      db,
                      "artists",
                      String(data.artistId)
                    )
                  );

                  if (
                    artistSnapshot.exists() &&
                    artistSnapshot.data().published === true
                  ) {
                    artistName = String(
                      artistSnapshot.data().name ||
                        "Unknown Artist"
                    );

                    artwork = String(
                      artistSnapshot.data().image || ""
                    );
                  }
                } catch (error) {
                  console.error(
                    "Artist loading failed:",
                    error
                  );
                }
              }

              if (data.releaseId) {
                try {
                  const releaseSnapshot = await getDoc(
                    doc(
                      db,
                      "releases",
                      String(data.releaseId)
                    )
                  );

                  if (
                    releaseSnapshot.exists() &&
                    releaseSnapshot.data().published === true &&
                    releaseSnapshot.data().artwork
                  ) {
                    artwork = String(
                      releaseSnapshot.data().artwork
                    );
                  }
                } catch (error) {
                  console.error(
                    "Release loading failed:",
                    error
                  );
                }
              }

              return {
                id: songId,
                title: String(
                  data.title || "Untitled Song"
                ),
                artistName,
                artwork,
                onDemandEnabled:
                  data.onDemandEnabled === true,
              } satisfies SongDetails;
            } catch (error) {
              console.error(
                "Unable to load song:",
                error
              );

              return null;
            }
          })
        );

        if (!active) return;

        const songMap: Record<string, SongDetails> = {};

        for (const song of results) {
          if (song) {
            songMap[song.id] = song;
          }
        }

        setSongs(songMap);
      } catch (error) {
        console.error(
          "Music library failed:",
          error
        );

        if (active) {
          setMessage(
            "Unable to load your saved music."
          );
        }
      } finally {
        if (active) {
          setLoadingDetails(false);
        }
      }
    }

    void loadSongDetails();

    return () => {
      active = false;
    };
  }, [favoriteIds, user]);

  // BUILD PLAYABLE MUSIC LIBRARY

  const playableSongs = useMemo<PersonalSong[]>(
    () =>
      favoriteIds
        .map((songId) => songs[songId])
        .filter(
          (song): song is SongDetails =>
            Boolean(song) &&
            song.onDemandEnabled === true
        )
        .map((song) => ({
          id: song.id,
          title: song.title,
          artistName: song.artistName,
          artwork: song.artwork,
        })),
    [favoriteIds, songs]
  );

  // CHECKING ACCOUNT

  if (checkingAuth) {
    return (
      <main className="min-h-screen bg-black p-8 text-white">
        Checking your account...
      </main>
    );
  }

  // SIGNED OUT

  if (!user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-black p-6 text-white">

        <div className="w-full max-w-md rounded-2xl bg-gray-900 p-8 text-center">

          <h1 className="text-3xl font-bold text-red-500">
            MY MUSIC
          </h1>

          <p className="mt-4 text-gray-400">
            Sign in to listen to your saved music.
          </p>

          <Link
            href="/login"
            className="mt-6 inline-block rounded-lg bg-red-600 px-6 py-3 font-bold"
          >
            SIGN IN
          </Link>

          <p className="mt-6 text-sm text-gray-400">
            New listener?{" "}
            <Link
              href="/register"
              className="text-red-500 hover:underline"
            >
              Create Account
            </Link>
          </p>

        </div>

      </main>
    );
  }

  return (
    <main className="min-h-screen bg-black p-6 text-white md:p-10">

      <div className="mx-auto max-w-4xl">

        <Link
          href="/"
          className="text-red-500 hover:underline"
        >
          ← Back to LOCAL MUSIC RADIO
        </Link>

        {/* PAGE HEADER */}

        <header className="mt-8">

          <h1 className="text-4xl font-bold text-red-500">
            MY MUSIC
          </h1>

          <p className="mt-3 text-gray-400">
            Your favorite songs, ready whenever you are.
          </p>

        </header>

        {/* PERSONAL MUSIC PLAYER AND SONG LIST */}

        <section className="mt-10">

          {loading || loadingDetails ? (
            <div className="rounded-2xl bg-gray-950 p-8 text-center text-gray-400">
              Loading your music library...
            </div>
          ) : favoriteIds.length === 0 ? (
            <div className="rounded-2xl border border-gray-800 bg-gray-950 p-8 text-center">

              <p className="text-5xl">❤️</p>

              <h2 className="mt-4 text-2xl font-bold">
                Your music library is empty
              </h2>

              <p className="mt-3 text-gray-400">
                Like songs while listening to Monroe Live
                and they'll automatically appear here.
              </p>

              <Link
                href="/#live"
                className="mt-6 inline-block rounded-lg bg-red-600 px-6 py-3 font-bold hover:bg-red-700"
              >
                DISCOVER MUSIC
              </Link>

            </div>
          ) : (
            <>

              <PersonalMusicPlayer
                key={user.uid}
                songs={playableSongs}
              />

              {playableSongs.length === 0 && (
                <p className="mt-4 rounded-xl border border-yellow-900 bg-yellow-950 p-5 text-center text-sm text-yellow-300">
                  Your liked songs are saved, but none
                  are currently approved for personal playback.
                </p>
              )}

              {playableSongs.length < favoriteIds.length && (
                <p className="mt-4 text-center text-sm text-gray-500">
                  Some saved songs are unavailable for
                  personal playback until approved.
                </p>
              )}

            </>
          )}

        </section>

        {message && (
          <p
            role="status"
            className="mt-6 text-center text-sm text-gray-300"
          >
            {message}
          </p>
        )}

      </div>

    </main>
  );
}