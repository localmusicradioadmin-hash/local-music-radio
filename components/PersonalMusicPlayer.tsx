"use client";

import {
  useEffect,
  useRef,
  useState,
} from "react";

import { auth } from "../lib/firebase";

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

export default function PersonalMusicPlayer({
  songs,
}: Props) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const audioUrlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);
  const songsRef = useRef(songs);

  const [currentIndex, setCurrentIndex] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [message, setMessage] = useState("");

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    songsRef.current = songs;
  }, [songs]);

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

    setPlaying(false);
    setLoading(false);
    setCurrentTime(0);
    setDuration(0);
  }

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
      if (audio) audio.pause();

      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
    };
  }, []);

  async function fetchAuthorizedAudio(
    songId: string,
    signal: AbortSignal
  ): Promise<Blob> {
    const user = auth.currentUser;

    if (!user) {
      throw new Error("Please sign in to play music.");
    }

    const token = await user.getIdToken();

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

  async function playSong(index: number) {
    if (index < 0 || index >= songs.length) return;

    const song = songs[index];

    clearAudio();

    const requestId = requestIdRef.current;
    const controller = new AbortController();

    abortRef.current = controller;

    setCurrentIndex(index);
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

      // Notify Monroe Live to pause for this listener.
      window.dispatchEvent(
        new Event("lmr:play-personal")
      );

      await audio.play();

      if (requestId !== requestIdRef.current) return;

      setPlaying(true);
      setMessage("");
    } catch (error) {
      if (requestId !== requestIdRef.current) return;

      console.error("Personal playback failed:", error);

      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to play this song."
      );

      setPlaying(false);
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }

  async function togglePlayback() {
    const audio = audioRef.current;

    if (!audio || loading) return;

    if (currentIndex < 0) {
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
        setMessage("Unable to resume playback.");
      }
    } else {
      audio.pause();
      setPlaying(false);
    }
  }

  function nextSong() {
    if (songs.length === 0) return;

    if (shuffle && songs.length > 1) {
      let next = currentIndex;

      while (next === currentIndex) {
        next = Math.floor(Math.random() * songs.length);
      }

      void playSong(next);
      return;
    }

    const next = currentIndex + 1;

    if (next >= songs.length) {
      if (repeat) {
        void playSong(0);
      } else {
        clearAudio();
        setCurrentIndex(-1);
      }

      return;
    }

    void playSong(next);
  }

  function previousSong() {
    if (songs.length === 0) return;

    const audio = audioRef.current;

    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }

    const previous = currentIndex - 1;

    if (previous < 0) {
      if (repeat) {
        void playSong(songs.length - 1);
      } else if (audio) {
        audio.currentTime = 0;
      }

      return;
    }

    void playSong(previous);
  }

  const currentSong =
    currentIndex >= 0
      ? songs[currentIndex]
      : null;

  function formatTime(seconds: number) {
    if (!Number.isFinite(seconds)) return "0:00";

    const safe = Math.max(0, Math.floor(seconds));

    return `${Math.floor(safe / 60)}:${String(
      safe % 60
    ).padStart(2, "0")}`;
  }

  return (
    <section className="rounded-2xl border border-gray-800 bg-gray-950 p-6 text-white">

      <h2 className="text-2xl font-bold text-red-500">
        🎧 PERSONAL MUSIC PLAYER
      </h2>

      <p className="mt-2 text-sm text-gray-400">
        Your music, your choice.
      </p>

      <div className="mt-6 rounded-xl bg-gray-900 p-6 text-center">

        <div className="mx-auto flex h-48 w-48 items-center justify-center overflow-hidden rounded-xl bg-gray-800">

          {currentSong?.artwork ? (
            <img
              src={currentSong.artwork}
              alt={`${currentSong.title} artwork`}
              className="h-full w-full object-contain"
            />
          ) : (
            <span className="text-6xl">🎵</span>
          )}

        </div>

        <h3 className="mt-5 text-xl font-bold">
          {currentSong?.title || "Choose a song"}
        </h3>

        <p className="mt-2 text-gray-400">
          {currentSong?.artistName || "Liked Songs"}
        </p>

        <audio
          ref={audioRef}
          preload="metadata"
          onTimeUpdate={(event) =>
            setCurrentTime(event.currentTarget.currentTime)
          }
          onLoadedMetadata={(event) =>
            setDuration(event.currentTarget.duration)
          }
          onEnded={() => {
            setPlaying(false);
            nextSong();
          }}
          onPause={() => setPlaying(false)}
          onPlay={() => setPlaying(true)}
        />

        <input
          type="range"
          min={0}
          max={Number.isFinite(duration) && duration > 0 ? duration : 1}
          value={Math.min(currentTime, Number.isFinite(duration) && duration > 0 ? duration : 1)}
          disabled={!currentSong || loading}
          onChange={(event) => {
            const audio = audioRef.current;

            if (audio) {
              audio.currentTime = Number(event.target.value);
            }
          }}
          aria-label="Seek through song"
          className="mt-6 w-full accent-red-600"
        />

        <div className="mt-2 flex justify-between text-sm text-gray-400">
          <span>{formatTime(currentTime)}</span>
          <span>{formatTime(duration)}</span>
        </div>

        <div className="mt-6 flex flex-wrap justify-center gap-3">

          <button
            type="button"
            onClick={previousSong}
            disabled={loading || songs.length === 0}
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
            className="rounded-lg bg-gray-700 px-4 py-3 disabled:opacity-50"
          >
            ⏭
          </button>

          <button
            type="button"
            onClick={() => setShuffle(!shuffle)}
            aria-pressed={shuffle}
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
            className="mt-5 text-sm text-gray-400"
          >
            {message}
          </p>
        )}

      </div>

      <div className="mt-6 space-y-2">

        {songs.map((song, index) => (
          <button
            key={song.id}
            type="button"
            onClick={() => void playSong(index)}
            disabled={loading}
            className={
              currentIndex === index
                ? "w-full rounded-lg border border-red-600 bg-red-950 p-4 text-left disabled:opacity-50"
                : "w-full rounded-lg bg-gray-900 p-4 text-left hover:bg-gray-800 disabled:opacity-50"
            }
          >
            <span className="font-bold">
              {index + 1}. {song.title}
            </span>

            <span className="mt-1 block text-sm text-gray-400">
              {song.artistName}
            </span>
          </button>
        ))}

        {songs.length === 0 && (
          <p className="text-center text-gray-400">
            No songs available.
          </p>
        )}

      </div>

    </section>
  );
}