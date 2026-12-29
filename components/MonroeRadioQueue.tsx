"use client";

import { useCallback, useEffect, useState } from "react";

import { onAuthStateChanged } from "firebase/auth";

import {
  collection,
  getDocs,
  query,
  where,
} from "firebase/firestore";

import { auth, db } from "../lib/firebase";

type Song = {
  id: string;
  title: string;
  artistId: string;
};

type Artist = {
  id: string;
  name: string;
};

const STATION_ID = "monroe-la";

function shuffleSongs(
  songs: Song[],
  previousId?: string
): Song[] {
  const shuffled = [...songs];

  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));

    [shuffled[i], shuffled[j]] = [
      shuffled[j],
      shuffled[i],
    ];
  }

  if (
    previousId &&
    shuffled.length > 1 &&
    shuffled[0].id === previousId
  ) {
    const swapIndex = shuffled.findIndex(
      (song) => song.id !== previousId
    );

    if (swapIndex > 0) {
      [shuffled[0], shuffled[swapIndex]] = [
        shuffled[swapIndex],
        shuffled[0],
      ];
    }
  }

  return shuffled;
}

function buildQueue(
  songs: Song[],
  previousId?: string
): Song[] {
  if (songs.length === 0) return [];

  const result: Song[] = [];
  let lastId = previousId;

  while (result.length < Math.max(8, songs.length)) {
    const round = shuffleSongs(songs, lastId);

    result.push(...round);

    lastId = round[round.length - 1]?.id;
  }

  return result;
}

export default function MonroeRadioQueue() {
  const [authorized, setAuthorized] = useState(false);
  const [checking, setChecking] = useState(true);

  const [songs, setSongs] = useState<Song[]>([]);
  const [artists, setArtists] = useState<Artist[]>([]);

  const [queue, setQueue] = useState<Song[]>([]);
  const [position, setPosition] = useState(0);

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;

    const unsubscribe = onAuthStateChanged(
      auth,
      async (user) => {
        if (!active) return;

        setChecking(true);
        setAuthorized(false);

        if (!user) {
          setChecking(false);
          return;
        }

        try {
          const token = await user.getIdTokenResult(true);

          if (active) {
            setAuthorized(token.claims.admin === true);
          }
        } catch (error) {
          console.error("Admin verification failed:", error);
        } finally {
          if (active) setChecking(false);
        }
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const loadSongs = useCallback(async () => {
    if (!authorized) return;

    setLoading(true);
    setMessage("");

    try {
      const songQuery = query(
        collection(db, "songs"),
        where("published", "==", true),
        where("rotationEnabled", "==", true),
        where("stationIds", "array-contains", STATION_ID)
      );

      const [songSnapshot, artistSnapshot] =
        await Promise.all([
          getDocs(songQuery),
          getDocs(collection(db, "artists")),
        ]);

      const songList: Song[] = songSnapshot.docs.map(
        (item) => ({
          id: item.id,
          title: String(item.data().title || "Untitled Song"),
          artistId: String(item.data().artistId || ""),
        })
      );

      const artistList: Artist[] = artistSnapshot.docs.map(
        (item) => ({
          id: item.id,
          name: String(item.data().name || "Unknown Artist"),
        })
      );

      setSongs(songList);
      setArtists(artistList);
      setQueue(buildQueue(songList));
      setPosition(0);

      setMessage(
        `${songList.length} approved Monroe songs loaded.`
      );
    } catch (error) {
      console.error("Queue loading failed:", error);

      setMessage(
        "Unable to load Monroe songs. Check Firestore permissions and indexes."
      );
    } finally {
      setLoading(false);
    }
  }, [authorized]);

  useEffect(() => {
    if (authorized) {
      void loadSongs();
    } else {
      setSongs([]);
      setArtists([]);
      setQueue([]);
    }
  }, [authorized, loadSongs]);

  function nextSong() {
    if (queue.length === 0) return;

    const nextPosition = position + 1;

    if (queue.length - nextPosition < 5) {
      const lastId = queue[queue.length - 1]?.id;

      setQueue((previous) => [
        ...previous,
        ...buildQueue(songs, lastId),
      ]);
    }

    setPosition(nextPosition);
  }

  function artistName(artistId: string) {
    return (
      artists.find((artist) => artist.id === artistId)?.name ||
      "Unknown Artist"
    );
  }

  if (checking) {
    return (
      <p className="text-gray-400">
        Checking administrator access...
      </p>
    );
  }

  if (!authorized) {
    return (
      <p className="text-red-400">
        Administrator access required.
      </p>
    );
  }

  const currentSong = queue[position];
  const upcoming = queue.slice(position + 1, position + 4);

  return (
    <section className="mx-auto w-full max-w-2xl rounded-2xl bg-gray-950 p-6 text-white">

      <div className="mb-6 text-center">

        <p className="font-bold text-red-500">
          LOCAL MUSIC RADIO
        </p>

        <h2 className="mt-2 text-3xl font-bold">
          MONROE RADIO QUEUE
        </h2>

        <p className="mt-2 text-sm text-gray-400">
          Administrator Rotation Preview
        </p>

      </div>

      <div className="rounded-xl bg-gray-900 p-6 text-center">

        <p className="mb-3 font-bold text-red-500">
          🎵 CURRENT QUEUE POSITION
        </p>

        {currentSong ? (
          <>
            <h3 className="text-2xl font-bold">
              {currentSong.title}
            </h3>

            <p className="mt-2 text-gray-400">
              {artistName(currentSong.artistId)}
            </p>
          </>
        ) : (
          <p className="text-gray-400">
            No approved Monroe songs available.
          </p>
        )}

      </div>

      <div className="mt-6 flex flex-wrap justify-center gap-3">

        <button
          type="button"
          onClick={nextSong}
          disabled={!currentSong || loading}
          className="rounded-lg bg-red-600 px-6 py-3 font-bold disabled:opacity-50"
        >
          ⏭ NEXT SONG
        </button>

        <button
          type="button"
          onClick={() => void loadSongs()}
          disabled={loading}
          className="rounded-lg bg-gray-700 px-6 py-3 font-bold disabled:opacity-50"
        >
          🔄 REFRESH LIBRARY
        </button>

      </div>

      <div className="mt-8 rounded-xl bg-gray-900 p-6">

        <h3 className="mb-5 text-xl font-bold text-red-500">
          ⏭ SONGS UP NEXT
        </h3>

        {upcoming.length === 0 ? (
          <p className="text-gray-400">
            No upcoming songs available.
          </p>
        ) : (
          <div className="space-y-3">

            {upcoming.map((song, index) => (
              <div
                key={`${position}-${index}`}
                className="rounded-lg bg-gray-800 p-4"
              >

                <p className="font-bold">
                  {index + 1}. {song.title}
                </p>

                <p className="mt-1 text-sm text-gray-400">
                  {artistName(song.artistId)}
                </p>

              </div>
            ))}

          </div>
        )}

      </div>

      {message && (
        <p
          role="status"
          className="mt-5 text-center text-sm text-gray-400"
        >
          {message}
        </p>
      )}

      <p className="mt-5 text-center text-xs text-gray-500">
        Queue preview only. Live broadcasting is not active.
      </p>

    </section>
  );
}