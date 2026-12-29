"use client";

import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import {
  collection,
  doc,
  getDocs,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import { getBlob, ref } from "firebase/storage";

import { auth, db, storage } from "../lib/firebase";

type Song = {
  id: string;
  title: string;
  storagePath: string;
};

function readDuration(blob: Blob): Promise<number> {
  return new Promise((resolve, reject) => {
    const audio = document.createElement("audio");
    const url = URL.createObjectURL(blob);

    let finished = false;

    const timer = window.setTimeout(() => {
      fail("Audio metadata timed out.");
    }, 20000);

    function cleanup() {
      window.clearTimeout(timer);
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.removeAttribute("src");
      audio.load();
      URL.revokeObjectURL(url);
    }

    function fail(message: string) {
      if (finished) return;
      finished = true;
      cleanup();
      reject(new Error(message));
    }

    audio.preload = "metadata";

    audio.onloadedmetadata = () => {
      const seconds = audio.duration;

      if (!Number.isFinite(seconds) || seconds <= 0) {
        fail("Unable to determine song duration.");
        return;
      }

      if (finished) return;

      finished = true;
      cleanup();
      resolve(Math.ceil(seconds));
    };

    audio.onerror = () => {
      fail("Unable to read the MP3.");
    };

    audio.src = url;
    audio.load();
  });
}

export default function SongDurationUpdater() {
  const [authorized, setAuthorized] = useState(false);
  const [checking, setChecking] = useState(true);

  const [songs, setSongs] = useState<Song[]>([]);
  const [loading, setLoading] = useState(false);
  const [updating, setUpdating] = useState(false);

  const [completed, setCompleted] = useState(0);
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

          if (active) {
            setMessage("Unable to verify administrator access.");
          }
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

  async function loadMissingSongs() {
    if (!authorized) return;

    setLoading(true);
    setMessage("");

    try {
      const snapshot = await getDocs(collection(db, "songs"));

      const missing: Song[] = snapshot.docs
        .filter((item) => {
          const duration = item.data().duration;

          return (
            typeof duration !== "number" ||
            !Number.isFinite(duration) ||
            duration <= 0
          );
        })
        .map((item) => ({
          id: item.id,
          title: String(item.data().title || "Untitled Song"),
          storagePath: String(item.data().storagePath || ""),
        }));

      setSongs(missing);
      setCompleted(0);

      setMessage(
        `${missing.length} song(s) need duration information.`
      );
    } catch (error) {
      console.error("Unable to load songs:", error);
      setMessage("Unable to load songs from Firestore.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (authorized) {
      void loadMissingSongs();
    } else {
      setSongs([]);
    }
  }, [authorized]);

  async function updateDurations() {
    if (!authorized || updating || songs.length === 0) return;

    setUpdating(true);
    setCompleted(0);

    let updated = 0;
    let failed = 0;

    for (const song of songs) {
      try {
        if (!song.storagePath.startsWith("music-library/")) {
          throw new Error("Invalid music storage path.");
        }

        const fileBlob = await getBlob(
          ref(storage, song.storagePath)
        );

        const duration = await readDuration(fileBlob);

        await updateDoc(doc(db, "songs", song.id), {
          duration,
          updatedAt: serverTimestamp(),
        });

        updated++;
      } catch (error) {
        failed++;

        console.error(
          `Unable to update ${song.title}:`,
          error
        );
      }

      setCompleted(updated + failed);
    }

    setUpdating(false);

    setMessage(
      `Finished. Updated: ${updated}. Failed: ${failed}.`
    );

    await loadMissingSongs();
  }

  if (checking) {
    return (
      <p className="text-gray-400">
        Checking administrator permissions...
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

  return (
    <section className="rounded-2xl bg-gray-900 p-6 text-white">

      <h2 className="text-2xl font-bold text-red-500">
        🎵 SONG DURATION UPDATER
      </h2>

      <p className="mt-3 text-gray-400">
        Update older songs without uploading them again.
      </p>

      <div className="mt-6 rounded-xl bg-gray-800 p-5">

        <p className="text-lg font-bold">
          Songs Missing Duration: {songs.length}
        </p>

        {songs.length > 0 && (
          <ul className="mt-4 space-y-2">

            {songs.map((song) => (
              <li
                key={song.id}
                className="rounded-lg bg-gray-950 p-3"
              >
                {song.title}
              </li>
            ))}

          </ul>
        )}

      </div>

      {updating && (
        <div className="mt-5">

          <p className="mb-2">
            Processing {completed} of {songs.length} songs
          </p>

          <progress
            value={completed}
            max={Math.max(songs.length, 1)}
            className="w-full"
          />

        </div>
      )}

      <div className="mt-6 flex flex-wrap gap-3">

        <button
          type="button"
          onClick={() => void updateDurations()}
          disabled={loading || updating || songs.length === 0}
          className="rounded-lg bg-red-600 px-6 py-3 font-bold disabled:opacity-50"
        >
          {updating ? "UPDATING..." : "UPDATE MISSING DURATIONS"}
        </button>

        <button
          type="button"
          onClick={() => void loadMissingSongs()}
          disabled={loading || updating}
          className="rounded-lg bg-gray-700 px-6 py-3 font-bold disabled:opacity-50"
        >
          REFRESH LIST
        </button>

      </div>

      {message && (
        <p role="status" className="mt-5 text-sm text-gray-300">
          {message}
        </p>
      )}

    </section>
  );
}
