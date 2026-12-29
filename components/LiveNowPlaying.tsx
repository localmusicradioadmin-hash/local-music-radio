"use client";

import { useEffect, useState } from "react";
import {
  doc,
  getDoc,
  onSnapshot,
  Timestamp,
} from "firebase/firestore";

import { db } from "../lib/firebase";

type Song = {
  id: string;
  title: string;
  artistId: string;
  duration: number;
  published: boolean;
};

type Artist = {
  name: string;
};

type Playback = {
  status: string;
  currentSongId: string;
  currentStartTime: Timestamp | null;
  currentEndTime: Timestamp | null;
  nextSongIds: string[];
};

const STATION_ID = "monroe-la";

function formatTime(seconds: number) {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  const remaining = safe % 60;

  return `${minutes}:${String(remaining).padStart(2, "0")}`;
}

export default function LiveNowPlaying() {
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [songs, setSongs] = useState<Record<string, Song>>({});
  const [artists, setArtists] = useState<Record<string, Artist>>({});

  const [now, setNow] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, "stationPlayback", STATION_ID),
      (snapshot) => {
        if (!snapshot.exists()) {
          setPlayback(null);
          setError("Station schedule not found.");
          setLoading(false);
          return;
        }

        const data = snapshot.data();

        setPlayback({
          status: String(data.status || "testing"),
          currentSongId: String(data.currentSongId || ""),
          currentStartTime:
            data.currentStartTime instanceof Timestamp
              ? data.currentStartTime
              : null,
          currentEndTime:
            data.currentEndTime instanceof Timestamp
              ? data.currentEndTime
              : null,
          nextSongIds: Array.isArray(data.nextSongIds)
            ? data.nextSongIds.filter(
                (id: unknown): id is string =>
                  typeof id === "string"
              )
            : [],
        });

        setError("");
        setLoading(false);
      },
      (err) => {
        console.error("Playback listener failed:", err);
        setError("Unable to load Monroe's schedule.");
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!playback) return;

    const ids = [
      playback.currentSongId,
      ...playback.nextSongIds,
    ].filter(Boolean);

    let active = true;

    async function loadSongDetails() {
      try {
        const uniqueIds = [...new Set(ids)];

        const results = await Promise.all(
          uniqueIds.map(async (id) => {
            try {
              const snapshot = await getDoc(doc(db, "songs", id));

              if (!snapshot.exists()) return null;

              const data = snapshot.data();

              if (data.published !== true) return null;

              return {
                id,
                title: String(data.title || "Untitled Song"),
                artistId: String(data.artistId || ""),
                duration: Number(data.duration || 0),
                published: true,
              } satisfies Song;
            } catch (err) {
              console.error("Unable to load song:", err);
              return null;
            }
          })
        );

        const songMap: Record<string, Song> = {};

        results.forEach((song) => {
          if (song) songMap[song.id] = song;
        });

        const artistIds = [
          ...new Set(
            Object.values(songMap)
              .map((song) => song.artistId)
              .filter(Boolean)
          ),
        ];

        const artistResults = await Promise.all(
          artistIds.map(async (id) => {
            try {
              const snapshot = await getDoc(doc(db, "artists", id));

              if (!snapshot.exists()) return null;

              const data = snapshot.data();

              if (data.published !== true) return null;

              return {
                id,
                name: String(data.name || "Unknown Artist"),
              };
            } catch (err) {
              console.error("Unable to load artist:", err);
              return null;
            }
          })
        );

        const artistMap: Record<string, Artist> = {};

        artistResults.forEach((artist) => {
          if (artist) {
            artistMap[artist.id] = {
              name: artist.name,
            };
          }
        });

        if (active) {
          setSongs(songMap);
          setArtists(artistMap);
        }
      } catch (err) {
        console.error("Song details failed:", err);
      }
    }

    void loadSongDetails();

    return () => {
      active = false;
    };
  }, [playback]);

  useEffect(() => {
  const updateClock = () => {
    setNow(Date.now());
  };

  updateClock();

  const timer = window.setInterval(updateClock, 1000);

  return () => window.clearInterval(timer);
}, []);

  const currentSong = playback
    ? songs[playback.currentSongId]
    : undefined;

  const startMs =
    playback?.currentStartTime?.toMillis() ?? 0;

  const endMs =
    playback?.currentEndTime?.toMillis() ?? 0;

  const totalSeconds =
    startMs > 0 && endMs > startMs
      ? (endMs - startMs) / 1000
      : 0;

  const elapsedSeconds =
    totalSeconds > 0
      ? Math.min(
          totalSeconds,
          Math.max(0, (now - startMs) / 1000)
        )
      : 0;

  const progress =
    totalSeconds > 0
      ? (elapsedSeconds / totalSeconds) * 100
      : 0;

  const scheduleExpired =
    endMs > 0 && now >= endMs;

  const upcoming = playback?.nextSongIds ?? [];

  if (loading) {
    return (
      <p className="text-gray-400">
        Loading Monroe's schedule...
      </p>
    );
  }

  if (error) {
    return (
      <p className="text-red-400">
        {error}
      </p>
    );
  }

  return (
    <section className="mx-auto w-full max-w-2xl rounded-2xl bg-gray-950 p-6 text-white">

      <header className="mb-6 text-center">
        <p className="text-sm font-bold text-red-500">
          LOCAL MUSIC RADIO
        </p>

        <h2 className="mt-2 text-3xl font-bold">
          MONROE LIVE RADIO
        </h2>

        <p className="mt-2 text-sm text-gray-400">
          Shared Station Schedule
        </p>
      </header>

      {playback?.status !== "live" && (
        <p className="mb-5 rounded-lg bg-yellow-950 p-3 text-center text-sm text-yellow-300">
          TEST MODE: Audio broadcasting is not active.
        </p>
      )}

      <div className="rounded-xl bg-gray-900 p-6 text-center">

        <p className="mb-4 font-bold text-red-500">
          NOW SCHEDULED
        </p>

        {currentSong ? (
          <>
            <h3 className="text-2xl font-bold">
              {currentSong.title}
            </h3>

            <p className="mt-2 text-gray-400">
              {artists[currentSong.artistId]?.name ||
                "Unknown Artist"}
            </p>

            {scheduleExpired && (
              <p className="mt-3 text-yellow-400">
                Schedule expired. Waiting for scheduler update.
              </p>
            )}

            <div className="mt-6">
              <div className="h-3 overflow-hidden rounded-full bg-gray-700">
                <div
                  className="h-full bg-red-600"
                  style={{ width: `${progress}%` }}
                />
              </div>

              <div className="mt-2 flex justify-between text-sm text-gray-400">
                <span>{formatTime(elapsedSeconds)}</span>
                <span>{formatTime(totalSeconds)}</span>
              </div>
            </div>
          </>
        ) : (
          <p className="text-gray-400">
            No scheduled song available.
          </p>
        )}

      </div>

      <div className="mt-8 rounded-xl bg-gray-900 p-6">

        <h3 className="mb-5 text-xl font-bold text-red-500">
          SONGS UP NEXT
        </h3>

        {upcoming.length === 0 ? (
          <p className="text-gray-400">
            No upcoming songs scheduled.
          </p>
        ) : (
          <div className="space-y-3">
            {upcoming.map((id, index) => {
              const song = songs[id];

              return (
                <div
                  key={`${id}-${index}`}
                  className="rounded-lg bg-gray-800 p-4"
                >
                  <p className="font-semibold">
                    {index + 1}.{" "}
                    {song?.title || "Loading song..."}
                  </p>

                  <p className="mt-1 text-sm text-gray-400">
                    {song
                      ? artists[song.artistId]?.name ||
                        "Unknown Artist"
                      : ""}
                  </p>
                </div>
              );
            })}
          </div>
        )}

      </div>

      <p className="mt-5 text-center text-xs text-gray-500">
        Schedule information only. No audio streaming.
      </p>

    </section>
  );
}