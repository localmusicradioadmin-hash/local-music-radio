"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";

import {
  onAuthStateChanged,
  type User,
} from "firebase/auth";

import {
  collection,
  deleteDoc,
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

type Favorite = {
  songId: string;
};

type SongDetails = PersonalSong & {
  onDemandEnabled: boolean;
};

export default function MyMusicPage() {
  const [user, setUser] = useState<User | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  const [favorites, setFavorites] = useState<Favorite[]>([]);

  const [songs, setSongs] = useState<
    Record<string, SongDetails>
  >({});

  const [loading, setLoading] = useState(true);
  const [loadingDetails, setLoadingDetails] = useState(false);

  const [removingId, setRemovingId] = useState("");
  const [message, setMessage] = useState("");

  // AUTHENTICATION

  useEffect(() => {
    return onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setCheckingAuth(false);
    });
  }, []);

  // LOAD SAVED SONGS

  useEffect(() => {
    if (!user) {
      setFavorites([]);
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

    return onSnapshot(
      favoritesQuery,
      (snapshot) => {
        setFavorites(
          snapshot.docs.map((item) => ({
            songId: item.id,
          }))
        );

        setLoading(false);
      },
      (error) => {
        console.error(
          "Library loading failed:",
          error
        );

        setMessage(
          "Unable to load your music library."
        );

        setLoading(false);
      }
    );
  }, [user]);

  // LOAD SONG INFORMATION

  useEffect(() => {
    if (!user || favorites.length === 0) {
      setSongs({});
      setLoadingDetails(false);
      return;
    }

    let active = true;

    setLoadingDetails(true);

    async function loadSongDetails() {
      try {
        const results = await Promise.all(
          favorites.map(async ({ songId }) => {
            try {
              const songSnapshot = await getDoc(
                doc(db, "songs", songId)
              );

              if (!songSnapshot.exists()) {
                return null;
              }

              const data = songSnapshot.data();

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
                "Song loading failed:",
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
          "Unable to load music library:",
          error
        );

        if (active) {
          setMessage(
            "Unable to load your music library."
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
  }, [favorites, user]);

  // APPROVED PERSONAL MUSIC

  const playableSongs = useMemo<PersonalSong[]>(
    () =>
      favorites
        .map(({ songId }) => songs[songId])
        .filter(
          (song): song is SongDetails =>
            Boolean(song) && song.onDemandEnabled
        )
        .map(({ id, title, artistName, artwork }) => ({
          id,
          title,
          artistName,
          artwork,
        })),
    [favorites, songs]
  );

  // REMOVE SAVED SONG

  async function handleRemove(songId: string) {
    if (!user || removingId) return;

    setRemovingId(songId);
    setMessage("");

    try {
      await deleteDoc(
        doc(
          db,
          "listenerFavorites",
          user.uid,
          "songs",
          songId
        )
      );

      setMessage(
        "Song removed from your music library."
      );
    } catch (error) {
      console.error(
        "Unable to remove song:",
        error
      );

      setMessage(
        "Unable to remove this song. Please try again."
      );
    } finally {
      setRemovingId("");
    }
  }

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
            MY MUSIC LIBRARY
          </h1>

          <p className="mt-4 text-gray-400">
            Sign in to access your saved music.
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
            MY MUSIC LIBRARY
          </h1>

          <p className="mt-3 text-gray-400">
            Every song you like is automatically saved here.
            Listen anytime, in your own order.
          </p>

        </header>

        {/* PERSONAL MUSIC PLAYER */}

        <section className="mt-10">

          <PersonalMusicPlayer
            key={user.uid}
            songs={playableSongs}
          />

          {loadingDetails && (
            <p className="mt-3 text-center text-sm text-gray-400">
              Loading your songs...
            </p>
          )}

          {!loadingDetails &&
            !loading &&
            favorites.length > 0 &&
            playableSongs.length === 0 && (
              <p className="mt-4 rounded-xl border border-yellow-900 bg-yellow-950 p-5 text-center text-yellow-300">
                Your songs are saved, but none are currently
                approved for on-demand playback.
              </p>
            )}

        </section>

        {/* ALL SAVED SONGS */}

        <section className="mt-8 rounded-2xl border border-gray-800 bg-gray-950 p-6">

          <div className="mb-6">

            <h2 className="text-2xl font-bold">
              🎵 ALL SAVED SONGS
            </h2>

            <p className="mt-2 text-sm text-gray-400">
              Your songs stay here until you remove them.
            </p>

          </div>

          {loading ? (
            <p className="text-gray-400">
              Loading your library...
            </p>
          ) : favorites.length === 0 ? (
            <div className="rounded-xl bg-gray-900 p-8 text-center">

              <p className="text-5xl">❤️</p>

              <h3 className="mt-4 text-xl font-bold">
                Your library is empty
              </h3>

              <p className="mt-3 text-gray-400">
                Like songs while listening to Monroe Live
                to add them automatically.
              </p>

              <Link
                href="/#live"
                className="mt-6 inline-block rounded-lg bg-red-600 px-6 py-3 font-bold"
              >
                DISCOVER MUSIC
              </Link>

            </div>
          ) : (
            <div className="space-y-3">

              {favorites.map(({ songId }, index) => {
                const song = songs[songId];

                return (
                  <article
                    key={songId}
                    className="flex flex-wrap items-center gap-4 rounded-xl bg-gray-900 p-4"
                  >

                    {/* ARTWORK */}

                    <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gray-800">

                      {song?.artwork ? (
                        <img
                          src={song.artwork}
                          alt={`${song.title} artwork`}
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <span className="text-2xl">
                          🎵
                        </span>
                      )}

                    </div>

                    {/* SONG INFORMATION */}

                    <div className="min-w-0 flex-1">

                      <p className="font-bold">
                        {index + 1}.{" "}
                        {song?.title ||
                          (loadingDetails
                            ? "Loading song..."
                            : "Song unavailable")}
                      </p>

                      <p className="mt-1 text-sm text-gray-400">
                        {song?.artistName ||
                          "Unknown Artist"}
                      </p>

                      {song && (
                        <p
                          className={
                            song.onDemandEnabled
                              ? "mt-2 text-xs text-green-400"
                              : "mt-2 text-xs text-yellow-400"
                          }
                        >
                          {song.onDemandEnabled
                            ? "▶ Ready to play"
                            : "Saved, awaiting playback approval"}
                        </p>
                      )}

                    </div>

                    {/* REMOVE BUTTON */}

                    <button
                      type="button"
                      disabled={removingId === songId}
                      onClick={() =>
                        void handleRemove(songId)
                      }
                      className="rounded-lg border border-red-700 px-4 py-2 text-sm font-bold text-red-400 hover:bg-red-950 disabled:opacity-50"
                    >
                      {removingId === songId
                        ? "REMOVING..."
                        : "REMOVE"}
                    </button>

                  </article>
                );
              })}

            </div>
          )}

        </section>

        {/* CUSTOM PLAYLISTS */}

        <section className="mt-8 rounded-2xl border border-gray-800 bg-gray-950 p-6">

          <h2 className="text-2xl font-bold">
            🎵 CUSTOM PLAYLISTS
          </h2>

          <p className="mt-3 text-gray-400">
            Optional playlists let you organize songs
            from your library into your own collections.
          </p>

          <div className="mt-6 rounded-xl bg-gray-900 p-8 text-center">

            <p className="text-4xl">🎧</p>

            <h3 className="mt-4 text-xl font-bold">
              Organize your music your way
            </h3>

            <p className="mt-3 text-gray-400">
              Custom playlist creation and sharing are coming next.
              Your main library works without them.
            </p>

          </div>

        </section>

      </div>

      {/* STATUS MESSAGE */}

      {message && (
        <p
          role="status"
          className="mx-auto mt-6 max-w-4xl text-center text-sm text-gray-300"
        >
          {message}
        </p>
      )}

    </main>
  );
}