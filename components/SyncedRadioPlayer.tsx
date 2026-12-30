"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

import {
  onAuthStateChanged,
  type User,
} from "firebase/auth";

import {
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
} from "firebase/firestore";

import { auth, db } from "../lib/firebase";

type Playback = {
  status: string;
  currentSongId: string;
  startMs: number;
  endMs: number;
  nextSongIds: string[];
};

type Song = {
  id: string;
  title: string;
  artistId: string;
  releaseId: string;
};

type Artist = {
  name: string;
  image: string;
};

type Release = {
  artwork: string;
};

const STATION_ID = "monroe-la";

function formatTime(seconds: number) {
  const safe = Math.max(0, Math.floor(seconds));

  return `${Math.floor(safe / 60)}:${String(
    safe % 60
  ).padStart(2, "0")}`;
}

export default function SyncedRadioPlayer() {
  const audioRef = useRef<HTMLAudioElement>(null);

  const listeningRef = useRef(false);
  const loadedSongRef = useRef("");
  const playbackRef = useRef<Playback | null>(null);

  const cancelAudioLoadRef =
    useRef<(() => void) | null>(null);

  const loadVersionRef = useRef(0);

  const [playback, setPlayback] =
    useState<Playback | null>(null);

  const [songs, setSongs] =
    useState<Record<string, Song>>({});

  const [artists, setArtists] =
    useState<Record<string, Artist>>({});

  const [releases, setReleases] =
    useState<Record<string, Release>>({});

  const [listening, setListening] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [now, setNow] = useState(0);

  // LISTENER FAVORITES

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [isFavorite, setIsFavorite] = useState(false);
  const [favoriteLoading, setFavoriteLoading] =
    useState(false);

  const [favoriteBusy, setFavoriteBusy] =
    useState(false);

  const [favoriteMessage, setFavoriteMessage] =
    useState("");

  const favoriteActionRef = useRef(false);

  const currentSongId =
    playback?.currentSongId || "";

  // CANCEL AN IN-PROGRESS AUDIO LOAD

  function cancelCurrentLoad() {
    loadVersionRef.current += 1;

    if (cancelAudioLoadRef.current) {
      cancelAudioLoadRef.current();
      cancelAudioLoadRef.current = null;
    }
  }

  // PAUSE RADIO WITHOUT AFFECTING THE BROADCAST

  function pauseRadio(
    reason = "Paused. Press LISTEN LIVE to rejoin the broadcast."
  ) {
    listeningRef.current = false;
    setListening(false);

    cancelCurrentLoad();

    audioRef.current?.pause();

    setMessage(reason);
  }

  // AUTOMATIC PLAYBACK COORDINATION

  useEffect(() => {
    function handlePersonalMusic() {
      pauseRadio(
        "Monroe Live paused while you listen to your personal music."
      );
    }

    window.addEventListener(
      "lmr:play-personal",
      handlePersonalMusic
    );

    return () => {
      window.removeEventListener(
        "lmr:play-personal",
        handlePersonalMusic
      );
    };
  }, []);

  // LISTENER AUTHENTICATION

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (currentUser) => {
        setUser(currentUser);
        setAuthLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  // WATCH CURRENT SONG FAVORITE STATUS

  useEffect(() => {
    setIsFavorite(false);
    setFavoriteMessage("");

    if (!user || !currentSongId) {
      setFavoriteLoading(false);
      return;
    }

    setFavoriteLoading(true);

    const favoriteRef = doc(
      db,
      "listenerFavorites",
      user.uid,
      "songs",
      currentSongId
    );

    const unsubscribe = onSnapshot(
      favoriteRef,
      (snapshot) => {
        setIsFavorite(snapshot.exists());
        setFavoriteLoading(false);
      },
      (error) => {
        console.error(
          "Favorite listener failed:",
          error
        );

        setFavoriteMessage(
          "Unable to check favorite status."
        );

        setFavoriteLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user, currentSongId]);

  // ADD OR REMOVE FAVORITE

  async function handleFavorite() {
    if (
      !user ||
      !currentSongId ||
      favoriteLoading ||
      favoriteActionRef.current
    ) {
      return;
    }

    const song = songs[currentSongId];

    if (!song) {
      setFavoriteMessage(
        "Song information is still loading."
      );
      return;
    }

    favoriteActionRef.current = true;
    setFavoriteBusy(true);
    setFavoriteMessage("");

    const favoriteRef = doc(
      db,
      "listenerFavorites",
      user.uid,
      "songs",
      currentSongId
    );

    try {
      if (isFavorite) {
        await deleteDoc(favoriteRef);

        setIsFavorite(false);

        setFavoriteMessage(
          "Song removed from your music library."
        );
      } else {
        await setDoc(favoriteRef, {
          songId: currentSongId,
          createdAt: serverTimestamp(),
        });

        setIsFavorite(true);

        setFavoriteMessage(
          "Song added to your music library!"
        );
      }
    } catch (error) {
      console.error(
        "Favorite action failed:",
        error
      );

      setFavoriteMessage(
        "Unable to update your music library."
      );
    } finally {
      favoriteActionRef.current = false;
      setFavoriteBusy(false);
    }
  }

  // SHARED FIREBASE RADIO SCHEDULE

  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, "stationPlayback", STATION_ID),

      (snapshot) => {
        if (!snapshot.exists()) {
          playbackRef.current = null;
          setPlayback(null);
          setMessage(
            "Station schedule unavailable."
          );
          setLoading(false);
          return;
        }

        const data = snapshot.data();

        const start = data.currentStartTime;
        const end = data.currentEndTime;

        const next: Playback = {
          status: String(
            data.status || "testing"
          ),

          currentSongId: String(
            data.currentSongId || ""
          ),

          startMs:
            start instanceof Timestamp
              ? start.toMillis()
              : 0,

          endMs:
            end instanceof Timestamp
              ? end.toMillis()
              : 0,

          nextSongIds: Array.isArray(
            data.nextSongIds
          )
            ? data.nextSongIds.filter(
                (id: unknown): id is string =>
                  typeof id === "string"
              )
            : [],
        };

        playbackRef.current = next;
        setPlayback(next);
        setLoading(false);
      },

      (error) => {
        console.error(
          "Playback listener failed:",
          error
        );

        setMessage(
          "Unable to load station schedule."
        );

        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  // LOAD SONGS, ARTISTS AND RELEASES

  useEffect(() => {
    if (!playback) return;

    const ids = [
      playback.currentSongId,
      ...playback.nextSongIds,
    ].filter(Boolean);

    let active = true;

    async function loadDetails() {
      const results = await Promise.all(
        [...new Set(ids)].map(async (id) => {
          try {
            const snapshot = await getDoc(
              doc(db, "songs", id)
            );

            if (!snapshot.exists()) return null;

            const data = snapshot.data();

            if (data.published !== true) {
              return null;
            }

            return {
              id,
              title: String(
                data.title || "Untitled Song"
              ),
              artistId: String(
                data.artistId || ""
              ),
              releaseId: String(
                data.releaseId || ""
              ),
            } satisfies Song;
          } catch (error) {
            console.error(
              "Unable to load song details:",
              error
            );

            return null;
          }
        })
      );

      if (!active) return;

      const songMap: Record<string, Song> = {};

      for (const song of results) {
        if (song) {
          songMap[song.id] = song;
        }
      }

      setSongs((previous) => ({
        ...previous,
        ...songMap,
      }));

      const artistIds = [
        ...new Set(
          Object.values(songMap)
            .map((song) => song.artistId)
            .filter(Boolean)
        ),
      ];

      const releaseIds = [
        ...new Set(
          Object.values(songMap)
            .map((song) => song.releaseId)
            .filter(Boolean)
        ),
      ];

      const [artistResults, releaseResults] =
        await Promise.all([
          Promise.all(
            artistIds.map(async (id) => {
              try {
                const snapshot = await getDoc(
                  doc(db, "artists", id)
                );

                if (!snapshot.exists()) {
                  return null;
                }

                const data = snapshot.data();

                if (data.published !== true) {
                  return null;
                }

                return {
                  id,
                  name: String(
                    data.name || "Unknown Artist"
                  ),
                  image: String(
                    data.image || ""
                  ),
                };
              } catch {
                return null;
              }
            })
          ),

          Promise.all(
            releaseIds.map(async (id) => {
              try {
                const snapshot = await getDoc(
                  doc(db, "releases", id)
                );

                if (!snapshot.exists()) {
                  return null;
                }

                const data = snapshot.data();

                if (data.published !== true) {
                  return null;
                }

                return {
                  id,
                  artwork: String(
                    data.artwork || ""
                  ),
                };
              } catch {
                return null;
              }
            })
          ),
        ]);

      if (!active) return;

      const artistMap: Record<string, Artist> = {};
      const releaseMap: Record<string, Release> = {};

      for (const artist of artistResults) {
        if (artist) {
          artistMap[artist.id] = {
            name: artist.name,
            image: artist.image,
          };
        }
      }

      for (const release of releaseResults) {
        if (release) {
          releaseMap[release.id] = {
            artwork: release.artwork,
          };
        }
      }

      setArtists((previous) => ({
        ...previous,
        ...artistMap,
      }));

      setReleases((previous) => ({
        ...previous,
        ...releaseMap,
      }));
    }

    void loadDetails();

    return () => {
      active = false;
    };
  }, [playback]);

  // UPDATE DISPLAY CLOCK

  useEffect(() => {
    const tick = () => setNow(Date.now());

    tick();

    const timer = window.setInterval(
      tick,
      1000
    );

    return () => {
      window.clearInterval(timer);
    };
  }, []);

  // WAIT FOR AUDIO METADATA

  async function waitForAudio(
    audio: HTMLAudioElement,
    version: number
  ): Promise<boolean> {
    return new Promise<boolean>(
      (resolve, reject) => {
        let finished = false;
        let timeout = 0;

        const cleanup = () => {
          window.clearTimeout(timeout);

          audio.removeEventListener(
            "loadedmetadata",
            onLoaded
          );

          audio.removeEventListener(
            "error",
            onError
          );

          if (
            cancelAudioLoadRef.current ===
            cancel
          ) {
            cancelAudioLoadRef.current = null;
          }
        };

        const finish = (
          result: boolean,
          error?: Error
        ) => {
          if (finished) return;

          finished = true;
          cleanup();

          if (error) {
            reject(error);
          } else {
            resolve(result);
          }
        };

        const onLoaded = () => {
          if (
            version !==
            loadVersionRef.current
          ) {
            finish(false);
            return;
          }

          finish(true);
        };

        const onError = () => {
          if (
            version !==
            loadVersionRef.current
          ) {
            finish(false);
            return;
          }

          finish(
            false,
            new Error("Unable to load audio.")
          );
        };

        const cancel = () => {
          finish(false);
        };

        timeout = window.setTimeout(() => {
          if (
            version !==
            loadVersionRef.current
          ) {
            finish(false);
            return;
          }

          finish(
            false,
            new Error(
              "Audio loading timed out."
            )
          );
        }, 15000);

        cancelAudioLoadRef.current = cancel;

        audio.addEventListener(
          "loadedmetadata",
          onLoaded
        );

        audio.addEventListener(
          "error",
          onError
        );

        audio.load();

        if (
          audio.readyState >=
          HTMLMediaElement.HAVE_METADATA
        ) {
          onLoaded();
        }
      }
    );
  }

  // SYNCHRONIZED LIVE PLAYBACK

  async function syncToLive() {
    const audio = audioRef.current;
    const current = playbackRef.current;

    if (
      !audio ||
      !current ||
      !current.currentSongId ||
      current.startMs <= 0 ||
      current.endMs <= Date.now()
    ) {
      setMessage(
        "No active scheduled song. Start the scheduler."
      );

      return;
    }

    const currentId = current.currentSongId;

    const currentVersion =
      loadVersionRef.current;

    if (
      loadedSongRef.current !== currentId
    ) {
      cancelCurrentLoad();

      const version =
        loadVersionRef.current;

      loadedSongRef.current = currentId;

      audio.pause();

      audio.src =
        `/api/radio/audio/${encodeURIComponent(
          currentId
        )}`;

      let loaded = false;

      try {
        loaded = await waitForAudio(
          audio,
          version
        );
      } catch (error) {
        if (
          version !==
          loadVersionRef.current
        ) {
          return;
        }

        loadedSongRef.current = "";

        throw error;
      }

      if (
        !loaded ||
        version !==
          loadVersionRef.current
      ) {
        return;
      }
    } else if (
      currentVersion !==
      loadVersionRef.current
    ) {
      return;
    }

    if (!listeningRef.current) return;

    const latest = playbackRef.current;

    if (
      !latest ||
      latest.currentSongId !== currentId
    ) {
      return;
    }

    const duration = Number.isFinite(
      audio.duration
    )
      ? audio.duration
      : (latest.endMs - latest.startMs) /
        1000;

    const target = Math.min(
      Math.max(0, duration - 0.5),
      Math.max(
        0,
        (Date.now() - latest.startMs) /
          1000
      )
    );

    if (
      Math.abs(
        audio.currentTime - target
      ) > 1.5
    ) {
      audio.currentTime = target;
    }

    await audio.play();

    if (
      playbackRef.current
        ?.currentSongId === currentId
    ) {
      setMessage("");
    }
  }

  // FOLLOW FIREBASE SONG CHANGES

  useEffect(() => {
    if (!playback?.currentSongId) return;

    if (listeningRef.current) {
      void syncToLive().catch(
        (error) => {
          console.error(
            "Live synchronization failed:",
            error
          );

          setMessage(
            "Unable to synchronize audio. Try LISTEN LIVE."
          );
        }
      );
    }
  }, [
    playback?.currentSongId,
    playback?.startMs,
  ]);

  // CORRECT PLAYBACK TIMING DRIFT

  useEffect(() => {
    if (!listening) return;

    const timer = window.setInterval(
      () => {
        const audio = audioRef.current;
        const current =
          playbackRef.current;

        if (
          !audio ||
          !current ||
          audio.paused ||
          loadedSongRef.current !==
            current.currentSongId
        ) {
          return;
        }

        const expected =
          (Date.now() -
            current.startMs) /
          1000;

        const total =
          (current.endMs -
            current.startMs) /
          1000;

        if (
          expected >= 0 &&
          expected < total &&
          Math.abs(
            audio.currentTime -
              expected
          ) > 3
        ) {
          audio.currentTime = expected;
        }
      },
      5000
    );

    return () => {
      window.clearInterval(timer);
    };
  }, [listening]);

  // CLEAN UP AUDIO ON UNMOUNT

  useEffect(() => {
    const audio = audioRef.current;

    return () => {
      cancelCurrentLoad();
      audio?.pause();
    };
  }, []);

  // LISTEN LIVE

  async function handleListen() {
    if (busy) return;

    setBusy(true);

    // Pause personal music before
    // attempting to start Monroe Live.
    window.dispatchEvent(
      new Event("lmr:play-radio")
    );

    listeningRef.current = true;
    setListening(true);

    try {
      await syncToLive();
    } catch (error) {
      console.error(
        "Unable to start listening:",
        error
      );

      setMessage(
        "Unable to start audio. Try again."
      );

      listeningRef.current = false;
      setListening(false);
    } finally {
      setBusy(false);
    }
  }

  // PAUSE BUTTON

  function handlePause() {
    pauseRadio();
  }

  // ARTIST NAME

  function getArtistName(song?: Song) {
    if (!song) {
      return "Unknown Artist";
    }

    return (
      artists[song.artistId]?.name ||
      "Unknown Artist"
    );
  }

  // ARTWORK

  function getArtwork(song?: Song) {
    if (!song) return "";

    return (
      releases[song.releaseId]?.artwork ||
      artists[song.artistId]?.image ||
      ""
    );
  }

  const currentSong = playback
    ? songs[playback.currentSongId]
    : undefined;

  const currentArtwork =
    getArtwork(currentSong);

  const totalSeconds = playback
    ? Math.max(
        0,
        (playback.endMs -
          playback.startMs) /
          1000
      )
    : 0;

  const elapsedSeconds = playback
    ? Math.min(
        totalSeconds,
        Math.max(
          0,
          (now - playback.startMs) /
            1000
        )
      )
    : 0;

  const progress =
    totalSeconds > 0
      ? (elapsedSeconds /
          totalSeconds) *
        100
      : 0;

  return (
    <section className="mx-auto w-full max-w-2xl rounded-2xl bg-gray-950 p-6 text-white">

      {/* HEADER */}

      <header className="mb-6 text-center">

        <p className="font-bold text-red-500">
          LOCAL MUSIC RADIO
        </p>

        <h2 className="mt-2 text-3xl font-bold">
          MONROE LIVE RADIO
        </h2>

        <p className="mt-2 text-sm text-gray-400">
          Synchronized Audio Preview
        </p>

      </header>

      {/* TEST MODE */}

      <div className="mb-5 rounded-lg bg-yellow-950 p-3 text-center text-sm text-yellow-300">
        TEST MODE: Scheduler must be running.
      </div>

      {/* NOW PLAYING */}

      <div className="rounded-xl bg-gray-900 p-6 text-center">

        <p className="mb-4 font-bold text-red-500">
          NOW PLAYING
        </p>

        {/* ALBUM ARTWORK */}

        <div className="mb-6 flex min-h-64 items-center justify-center rounded-xl bg-gray-800 p-4">

          {currentArtwork ? (
            <img
              src={currentArtwork}
              alt={`${currentSong?.title || "Song"} artwork`}
              className="max-h-72 max-w-full rounded-lg object-contain"
            />
          ) : (
            <span className="text-7xl">
              🎵
            </span>
          )}

        </div>

        {loading ? (
          <p className="text-gray-400">
            Loading station...
          </p>
        ) : currentSong ? (
          <>

            {/* SONG TITLE */}

            <h3 className="text-2xl font-bold">
              {currentSong.title}
            </h3>

            {/* ARTIST NAME */}

            <p className="mt-2 text-gray-400">
              {getArtistName(currentSong)}
            </p>

            {/* FAVORITE BUTTON */}

            <div className="mt-5">

              {authLoading ? (
                <p className="text-sm text-gray-400">
                  Checking listener account...
                </p>
              ) : user ? (
                <button
                  type="button"
                  onClick={() =>
                    void handleFavorite()
                  }
                  disabled={
                    favoriteBusy ||
                    favoriteLoading ||
                    !currentSong
                  }
                  aria-pressed={isFavorite}
                  className={
                    isFavorite
                      ? "rounded-lg border border-red-500 bg-red-950 px-6 py-3 font-bold text-red-300 disabled:opacity-50"
                      : "rounded-lg bg-gray-700 px-6 py-3 font-bold text-white hover:bg-gray-600 disabled:opacity-50"
                  }
                >
                  {favoriteBusy ||
                  favoriteLoading
                    ? "PLEASE WAIT..."
                    : isFavorite
                      ? "❤️ REMOVE FROM FAVORITES"
                      : "🤍 ADD TO FAVORITES"}
                </button>
              ) : (
                <Link
                  href="/login"
                  className="inline-block rounded-lg bg-gray-700 px-6 py-3 font-bold hover:bg-gray-600"
                >
                  ❤️ SIGN IN TO SAVE SONG
                </Link>
              )}

              {favoriteMessage && (
                <p
                  role="status"
                  className="mt-3 text-sm text-gray-300"
                >
                  {favoriteMessage}
                </p>
              )}

            </div>

            {/* SONG PROGRESS */}

            <div className="mt-6 h-3 overflow-hidden rounded-full bg-gray-700">

              <div
                className="h-full bg-red-600"
                style={{
                  width: `${progress}%`,
                }}
              />

            </div>

            <div className="mt-2 flex justify-between text-sm text-gray-400">

              <span>
                {formatTime(
                  elapsedSeconds
                )}
              </span>

              <span>
                {formatTime(
                  totalSeconds
                )}
              </span>

            </div>

          </>
        ) : (
          <p className="text-gray-400">
            Waiting for scheduled music...
          </p>
        )}

      </div>

      {/* AUDIO ELEMENT */}

      <audio
        ref={audioRef}
        preload="metadata"
        onEnded={() => {
          audioRef.current?.pause();

          setMessage(
            "Waiting for the next scheduled song..."
          );
        }}
        className="mt-5 w-full"
      />

      {/* PLAYBACK CONTROLS */}

      <div className="mt-6 flex justify-center gap-3">

        <button
          type="button"
          disabled={busy || loading}
          onClick={() =>
            void handleListen()
          }
          className="rounded-lg bg-red-600 px-6 py-3 font-bold disabled:opacity-50"
        >
          {busy
            ? "CONNECTING..."
            : "▶ LISTEN LIVE"}
        </button>

        <button
          type="button"
          onClick={handlePause}
          disabled={!listening}
          className="rounded-lg bg-gray-700 px-6 py-3 font-bold disabled:opacity-50"
        >
          ⏸ PAUSE
        </button>

      </div>

      {/* UPCOMING SONGS */}

      <div className="mt-8 rounded-xl bg-gray-900 p-6">

        <h3 className="mb-5 text-xl font-bold text-red-500">
          SONGS UP NEXT
        </h3>

        <div className="space-y-3">

          {(playback?.nextSongIds || []).map(
            (id, index) => {
              const song = songs[id];
              const artwork =
                getArtwork(song);

              return (
                <div
                  key={`${id}-${index}`}
                  className="flex items-center gap-4 rounded-lg bg-gray-800 p-3"
                >

                  {/* ARTWORK */}

                  <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gray-700 p-1">

                    {artwork ? (
                      <img
                        src={artwork}
                        alt={`${song?.title || "Song"} artwork`}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-2xl">
                        🎵
                      </span>
                    )}

                  </div>

                  {/* SONG DETAILS */}

                  <div>

                    <p className="font-semibold">
                      {index + 1}.{" "}
                      {song?.title ||
                        "Loading song..."}
                    </p>

                    <p className="mt-1 text-sm text-gray-400">
                      {getArtistName(song)}
                    </p>

                  </div>

                </div>
              );
            }
          )}

        </div>

      </div>

      {/* PLAYBACK STATUS */}

      {message && (
        <p
          role="status"
          className="mt-5 text-center text-sm text-gray-400"
        >
          {message}
        </p>
      )}

    </section>
  );
}