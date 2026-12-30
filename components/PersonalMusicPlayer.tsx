"use client";

import {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  onAuthStateChanged,
  type User,
} from "firebase/auth";

import {
  deleteDoc,
  doc,
} from "firebase/firestore";

import { auth, db } from "../lib/firebase";

export type PersonalSong = {
  id: string;
  title: string;
  artistName: string;
  artwork: string;
};

type Props = {
  songs: PersonalSong[];
};

const CHUNK_SIZE = 2 * 1024 * 1024;
const MAX_AUDIO_SIZE = 100 * 1024 * 1024;

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds)) return "0:00";

  const safe = Math.max(0, Math.floor(seconds));

  return `${Math.floor(safe / 60)}:${String(
    safe % 60
  ).padStart(2, "0")}`;
}

export default function PersonalMusicPlayer({
  songs,
}: Props) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const audioUrlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const requestIdRef = useRef(0);
  const songsRef = useRef(songs);
  const currentSongIdRef = useRef("");

  const [user, setUser] = useState<User | null>(null);

  const [currentSongId, setCurrentSongId] = useState("");
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);

  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);

  const [message, setMessage] = useState("");
  const [removingId, setRemovingId] = useState("");

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  // KEEP SONG LIST CURRENT

  useEffect(() => {
    songsRef.current = songs;
  }, [songs]);

  // WATCH AUTHENTICATION

  useEffect(() => {
    return onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });
  }, []);

  // STOP AUDIO AND CANCEL PENDING DOWNLOADS

  function clearAudio() {
    requestIdRef.current += 1;

    abortRef.current?.abort();
    abortRef.current = null;

    const audio = audioRef.current;

    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }

    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }

    currentSongIdRef.current = "";

    setCurrentSongId("");
    setPlaying(false);
    setLoading(false);
    setCurrentTime(0);
    setDuration(0);
  }

  // PAUSE PERSONAL MUSIC WHEN RADIO STARTS

  useEffect(() => {
    function pauseForRadio() {
      clearAudio();
      setMessage("Paused for Monroe Live Radio.");
    }

    window.addEventListener(
      "lmr:play-radio",
      pauseForRadio
    );

    return () => {
      window.removeEventListener(
        "lmr:play-radio",
        pauseForRadio
      );

      requestIdRef.current += 1;
      abortRef.current?.abort();

      const audio = audioRef.current;
      audio?.pause();

      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
    };
  }, []);

  // STOP IF CURRENT SONG IS REMOVED FROM THE LIBRARY

  useEffect(() => {
    if (
      currentSongIdRef.current &&
      !songs.some(
        (song) => song.id === currentSongIdRef.current
      )
    ) {
      clearAudio();
      setMessage(
        "The current song was removed from your library."
      );
    }
  }, [songs]);

  // STOP IF LISTENER SIGNS OUT

  useEffect(() => {
    if (!user && currentSongIdRef.current) {
      clearAudio();
      setMessage("Sign in to play your saved music.");
    }
  }, [user]);

  // DOWNLOAD AUTHORIZED AUDIO

  async function fetchAuthorizedAudio(
    songId: string,
    signal: AbortSignal
  ): Promise<Blob> {
    const currentUser = auth.currentUser;

    if (!currentUser) {
      throw new Error("Please sign in to play music.");
    }

    const token = await currentUser.getIdToken();

    const chunks: BlobPart[] = [];

    let totalSize: number | null = null;
    let offset = 0;

    while (totalSize === null || offset < totalSize) {
      if (signal.aborted) {
        throw new DOMException(
          "Playback canceled",
          "AbortError"
        );
      }

      const response = await fetch(
        `/api/music/play/${encodeURIComponent(songId)}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            Range: `bytes=${offset}-${offset + CHUNK_SIZE - 1}`,
          },
          cache: "no-store",
          signal,
        }
      );

      if (!response.ok || response.status !== 206) {
        if (response.status === 401) {
          throw new Error(
            "Your session expired. Please sign in again."
          );
        }

        if (response.status === 403) {
          throw new Error(
            "This song is not approved for personal playback."
          );
        }

        throw new Error(
          `Unable to load audio. Server returned ${response.status}.`
        );
      }

      const contentRange = response.headers.get(
        "Content-Range"
      );

      const match = contentRange?.match(
        /^bytes (\d+)-(\d+)\/(\d+)$/
      );

      if (!match) {
        throw new Error("Invalid audio response.");
      }

      const start = Number(match[1]);
      const end = Number(match[2]);
      const size = Number(match[3]);

      if (
        !Number.isSafeInteger(size) ||
        size <= 0 ||
        size > MAX_AUDIO_SIZE ||
        start !== offset ||
        end < start ||
        end >= size ||
        (totalSize !== null && size !== totalSize)
      ) {
        throw new Error("Invalid audio file range.");
      }

      totalSize = size;

      const chunk = await response.blob();

      if (chunk.size !== end - start + 1) {
        throw new Error("Incomplete audio download.");
      }

      chunks.push(chunk);
      offset = end + 1;
    }

    return new Blob(chunks, {
      type: "audio/mpeg",
    });
  }

  // PLAY A SELECTED SONG

  async function playSong(index: number) {
    const song = songsRef.current[index];

    if (!song) return;

    clearAudio();

    const requestId = requestIdRef.current;
    const controller = new AbortController();

    abortRef.current = controller;

    currentSongIdRef.current = song.id;
    setCurrentSongId(song.id);

    setLoading(true);
    setMessage("Loading your music...");

    try {
      const blob = await fetchAuthorizedAudio(
        song.id,
        controller.signal
      );

      if (requestId !== requestIdRef.current) return;

      const audio = audioRef.current;

      if (!audio) return;

      const url = URL.createObjectURL(blob);

      audioUrlRef.current = url;
      audio.src = url;

      // Pause Monroe Live for this listener.
      window.dispatchEvent(
        new Event("lmr:play-personal")
      );

      await audio.play();

      if (requestId !== requestIdRef.current) return;

      setPlaying(true);
      setMessage("");
    } catch (error) {
      if (requestId !== requestIdRef.current) return;

      console.error(
        "Personal playback failed:",
        error
      );

      setPlaying(false);

      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to play this song."
      );
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }

  // PLAY OR PAUSE

  async function togglePlayback() {
    const audio = audioRef.current;

    if (!audio || loading) return;

    if (!currentSongIdRef.current) {
      await playSong(0);
      return;
    }

    if (audio.paused) {
      try {
        window.dispatchEvent(
          new Event("lmr:play-personal")
        );

        await audio.play();

        setPlaying(true);
        setMessage("");
      } catch {
        setMessage(
          "Unable to resume playback."
        );
      }
    } else {
      audio.pause();
      setPlaying(false);
    }
  }

  // NEXT SONG

  function nextSong() {
    const currentSongs = songsRef.current;

    if (currentSongs.length === 0) {
      clearAudio();
      return;
    }

    const currentIndex = currentSongs.findIndex(
      (song) => song.id === currentSongIdRef.current
    );

    if (shuffle && currentSongs.length > 1) {
      let next = currentIndex;

      while (next === currentIndex) {
        next = Math.floor(
          Math.random() * currentSongs.length
        );
      }

      void playSong(next);
      return;
    }

    const next = currentIndex + 1;

    if (next >= currentSongs.length) {
      if (repeat) {
        void playSong(0);
      } else {
        clearAudio();
        setMessage("End of your music library.");
      }

      return;
    }

    void playSong(next);
  }

  // PREVIOUS SONG

  function previousSong() {
    const currentSongs = songsRef.current;

    if (currentSongs.length === 0) return;

    const audio = audioRef.current;

    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }

    const currentIndex = currentSongs.findIndex(
      (song) => song.id === currentSongIdRef.current
    );

    if (currentIndex <= 0) {
      if (repeat) {
        void playSong(currentSongs.length - 1);
      } else if (audio) {
        audio.currentTime = 0;
      }

      return;
    }

    void playSong(currentIndex - 1);
  }

  // REMOVE SONG FROM PERSONAL LIBRARY

  async function removeFromLibrary(songId: string) {
    const currentUser = auth.currentUser;

    if (!currentUser || removingId) return;

    setRemovingId(songId);
    setMessage("");

    try {
      await deleteDoc(
        doc(
          db,
          "listenerFavorites",
          currentUser.uid,
          "songs",
          songId
        )
      );

      if (currentSongIdRef.current === songId) {
        clearAudio();
      }

      setMessage(
        "Song removed from your music library."
      );
    } catch (error) {
      console.error(
        "Unable to remove favorite:",
        error
      );

      setMessage(
        "Unable to remove this song. Please try again."
      );
    } finally {
      setRemovingId("");
    }
  }

  const currentSong = songs.find(
    (song) => song.id === currentSongId
  );

  return (
    <section className="rounded-2xl border border-gray-800 bg-gray-950 p-6 text-white">

      {/* PLAYER HEADER */}

      <h2 className="text-2xl font-bold text-red-500">
        🎧 MY MUSIC
      </h2>

      <p className="mt-2 text-sm text-gray-400">
        Your favorite songs, ready whenever you are.
      </p>

      {/* CURRENT SONG */}

      <div className="mt-6 rounded-xl bg-gray-900 p-6 text-center">

        <div className="mx-auto flex h-48 w-48 items-center justify-center overflow-hidden rounded-xl bg-gray-800">

          {currentSong?.artwork ? (
            <img
              src={currentSong.artwork}
              alt={`${currentSong.title} artwork`}
              className="h-full w-full object-contain"
            />
          ) : (
            <span className="text-6xl">
              🎵
            </span>
          )}

        </div>

        <h3 className="mt-5 text-xl font-bold">
          {currentSong?.title || "Choose a song"}
        </h3>

        <p className="mt-2 text-gray-400">
          {currentSong?.artistName || "Your Music Library"}
        </p>

        {/* AUDIO ELEMENT */}

        <audio
          ref={audioRef}
          preload="metadata"
          onTimeUpdate={(event) =>
            setCurrentTime(
              event.currentTarget.currentTime
            )
          }
          onLoadedMetadata={(event) =>
            setDuration(
              event.currentTarget.duration
            )
          }
          onEnded={() => {
            setPlaying(false);
            nextSong();
          }}
          onPause={() => setPlaying(false)}
          onPlay={() => setPlaying(true)}
        />

        {/* PROGRESS BAR */}

        <input
          type="range"
          min={0}
          max={
            Number.isFinite(duration) && duration > 0
              ? duration
              : 1
          }
          value={Math.min(
            currentTime,
            Number.isFinite(duration) && duration > 0
              ? duration
              : 1
          )}
          disabled={!currentSong || loading}
          onChange={(event) => {
            const audio = audioRef.current;

            if (audio) {
              audio.currentTime = Number(
                event.target.value
              );
            }
          }}
          aria-label="Seek through song"
          className="mt-6 w-full accent-red-600"
        />

        <div className="mt-2 flex justify-between text-sm text-gray-400">
          <span>{formatTime(currentTime)}</span>
          <span>{formatTime(duration)}</span>
        </div>

        {/* PLAYBACK CONTROLS */}

        <div className="mt-6 flex flex-wrap justify-center gap-3">

          <button
            type="button"
            onClick={previousSong}
            disabled={loading || songs.length === 0}
            aria-label="Previous song"
            className="rounded-lg bg-gray-700 px-4 py-3 disabled:opacity-50"
          >
            ⏮
          </button>

          <button
            type="button"
            onClick={() => void togglePlayback()}
            disabled={loading || songs.length === 0}
            className="rounded-lg bg-red-600 px-6 py-3 font-bold disabled:opacity-50"
          >
            {loading
              ? "LOADING..."
              : playing
                ? "⏸ PAUSE"
                : "▶ PLAY"}
          </button>

          <button
            type="button"
            onClick={nextSong}
            disabled={loading || songs.length === 0}
            aria-label="Next song"
            className="rounded-lg bg-gray-700 px-4 py-3 disabled:opacity-50"
          >
            ⏭
          </button>

          <button
            type="button"
            onClick={() => setShuffle(!shuffle)}
            aria-pressed={shuffle}
            aria-label="Shuffle"
            className={
              shuffle
                ? "rounded-lg bg-red-600 px-4 py-3"
                : "rounded-lg bg-gray-700 px-4 py-3"
            }
          >
            🔀
          </button>

          <button
            type="button"
            onClick={() => setRepeat(!repeat)}
            aria-pressed={repeat}
            aria-label="Repeat library"
            className={
              repeat
                ? "rounded-lg bg-red-600 px-4 py-3"
                : "rounded-lg bg-gray-700 px-4 py-3"
            }
          >
            🔁
          </button>

        </div>

        {message && (
          <p
            role="status"
            className="mt-5 text-sm text-gray-300"
          >
            {message}
          </p>
        )}

      </div>

      {/* SAVED SONG LIST */}

      <div className="mt-6 space-y-3">

        {songs.map((song, index) => (
          <div
            key={song.id}
            className={
              currentSongId === song.id
                ? "flex flex-wrap items-center gap-3 rounded-lg border border-red-600 bg-red-950 p-4"
                : "flex flex-wrap items-center gap-3 rounded-lg bg-gray-900 p-4"
            }
          >

            {/* PLAY SONG */}

            <button
              type="button"
              onClick={() => void playSong(index)}
              disabled={loading}
              className="min-w-0 flex-1 text-left disabled:opacity-50"
            >
              <span className="block font-bold">
                {index + 1}. {song.title}
              </span>

              <span className="mt-1 block text-sm text-gray-400">
                {song.artistName}
              </span>
            </button>

            {/* REMOVE SONG */}

            <button
              type="button"
              onClick={() =>
                void removeFromLibrary(song.id)
              }
              disabled={removingId === song.id}
              aria-label={`Remove ${song.title} from library`}
              className="rounded-lg border border-red-700 px-4 py-2 text-sm font-bold text-red-400 hover:bg-red-950 disabled:opacity-50"
            >
              {removingId === song.id
                ? "REMOVING..."
                : "❤️ REMOVE"}
            </button>

          </div>
        ))}

        {songs.length === 0 && (
          <p className="rounded-lg bg-gray-900 p-6 text-center text-gray-400">
            No playable songs in your library yet.
          </p>
        )}

      </div>

    </section>
  );
}