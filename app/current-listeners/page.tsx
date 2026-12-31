"use client";

import {
  useCallback,
  useEffect,
  useState,
} from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

type OnlineListener = {
  id: string;
  displayName: string;
  hasPhoto: boolean;
};

type OnlineResponse = {
  count: number;
  listeners: OnlineListener[];
};

const REFRESH_INTERVAL = 15000;

function ListenerPhoto({
  listener,
}: {
  listener: OnlineListener;
}) {
  const [photoFailed, setPhotoFailed] = useState(false);

  useEffect(() => {
    setPhotoFailed(false);
  }, [listener.id, listener.hasPhoto]);

  const photoURL =
    `/api/listeners/photo/${encodeURIComponent(listener.id)}`;

  return (
    <div className="relative">
      <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-4 border-red-600 bg-gray-800 sm:h-28 sm:w-28">
        {listener.hasPhoto && !photoFailed ? (
          <img
            src={photoURL}
            alt={`${listener.displayName}'s profile picture`}
            className="h-full w-full object-cover"
            onError={() => setPhotoFailed(true)}
          />
        ) : (
          <span className="text-5xl">👤</span>
        )}
      </div>

      <span
        className="absolute bottom-1 right-1 h-5 w-5 rounded-full border-4 border-gray-950 bg-green-500"
        aria-label="Online"
      />
    </div>
  );
}

export default function CurrentListenersPage() {
  const router = useRouter();

  const [listeners, setListeners] =
    useState<OnlineListener[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] =
    useState<Date | null>(null);

  const loadListeners = useCallback(async () => {
    try {
      setRefreshing(true);

      const response = await fetch(
        "/api/listeners/online",
        {
          credentials: "same-origin",
          cache: "no-store",
        }
      );

      if (response.status === 401) {
        router.replace("/");
        return;
      }

      if (!response.ok) {
        throw new Error("Unable to load listeners.");
      }

      const data: OnlineResponse = await response.json();

      const safeListeners = Array.isArray(data.listeners)
        ? data.listeners.filter(
            (item) =>
              typeof item.id === "string" &&
              typeof item.displayName === "string" &&
              typeof item.hasPhoto === "boolean"
          )
        : [];

      setListeners(safeListeners);
      setLastUpdated(new Date());
      setError("");
    } catch (error) {
      console.error("Listener directory failed:", error);
      setError("Unable to load current listeners.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [router]);

  useEffect(() => {
    void loadListeners();

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadListeners();
      }
    }, REFRESH_INTERVAL);

    return () => window.clearInterval(timer);
  }, [loadListeners]);

  return (
    <main className="min-h-screen bg-black px-4 py-8 text-white md:px-10">
      <div className="mx-auto max-w-6xl">

        <Link
          href="/"
          className="font-semibold text-red-500 hover:text-red-400"
        >
          ← BACK TO RADIO
        </Link>

        <header className="mt-10 text-center">
          <h1 className="text-3xl font-black text-red-500 md:text-4xl">
            CURRENT LISTENERS
          </h1>

          <p className="mt-4 text-gray-400">
            Connect with members of LOCAL MUSIC RADIO.
          </p>
        </header>

        {/* ONLINE COUNT */}

        <section className="mt-10 rounded-2xl border border-gray-800 bg-gray-950 p-6 text-center">

          <div className="flex items-center justify-center gap-3">
            <span className="h-4 w-4 rounded-full bg-green-500" />

            <span className="text-3xl font-black">
              {loading ? "..." : listeners.length}
            </span>
          </div>

          <p className="mt-3 font-bold text-green-400">
            CURRENT LISTENERS ONLINE
          </p>

          <p className="mt-3 text-sm text-gray-400">
            Showing members who enabled online visibility.
          </p>

          <button
            type="button"
            onClick={() => void loadListeners()}
            disabled={refreshing}
            className="mt-5 rounded-lg border border-gray-700 bg-gray-800 px-5 py-3 text-sm font-bold hover:bg-gray-700 disabled:opacity-50"
          >
            {refreshing ? "UPDATING..." : "↻ REFRESH"}
          </button>
        </section>

        {error && (
          <p
            role="alert"
            className="mt-6 rounded-lg bg-red-950 p-4 text-center text-red-300"
          >
            {error}
          </p>
        )}

        {loading && (
          <p className="mt-10 text-center text-gray-400">
            Loading current listeners...
          </p>
        )}

        {/* EMPTY DIRECTORY */}

        {!loading && !error && listeners.length === 0 && (
          <section className="mt-10 rounded-2xl border border-gray-800 bg-gray-950 p-10 text-center">

            <div className="text-6xl">👥</div>

            <h2 className="mt-5 text-2xl font-bold">
              No visible listeners online
            </h2>

            <p className="mt-4 text-gray-400">
              Members appear here when connected and opted in.
            </p>

            <Link
              href="/profile"
              className="mt-7 inline-block rounded-xl bg-red-600 px-6 py-4 font-bold hover:bg-red-700"
            >
              MANAGE PRIVACY SETTINGS
            </Link>
          </section>
        )}

        {/* CLICKABLE MEMBER CIRCLES */}

        {!loading && listeners.length > 0 && (
          <section className="mt-10">

            <h2 className="mb-7 text-2xl font-bold">
              ONLINE MEMBERS
            </h2>

            <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">

              {listeners.map((listener) => (
                <Link
                  key={listener.id}
                  href={`/current-listeners/${encodeURIComponent(
                    listener.id
                  )}`}
                  className="flex flex-col items-center rounded-2xl border border-gray-800 bg-gray-950 p-5 text-center transition hover:border-red-600 hover:bg-gray-900 focus-visible:outline-2 focus-visible:outline-red-500"
                  aria-label={`View ${listener.displayName}'s profile`}
                >
                  <ListenerPhoto listener={listener} />

                  <h3 className="mt-5 w-full break-words text-lg font-bold">
                    {listener.displayName}
                  </h3>

                  <p className="mt-2 text-xs font-semibold text-green-400">
                    ● ONLINE
                  </p>

                  <span className="mt-5 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white">
                    VIEW PROFILE
                  </span>
                </Link>
              ))}

            </div>
          </section>
        )}

        {/* PRIVACY SETTINGS */}

        <section className="mt-12 rounded-xl border border-gray-800 bg-gray-950 p-6 text-center">

          <h2 className="text-xl font-bold">
            YOUR PRIVACY MATTERS
          </h2>

          <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-gray-400">
            You control whether other members can see you online.
          </p>

          <Link
            href="/profile"
            className="mt-6 inline-block rounded-lg bg-red-600 px-6 py-3 font-bold hover:bg-red-700"
          >
            PRIVACY SETTINGS
          </Link>
        </section>

        {lastUpdated && (
          <p className="mt-8 text-center text-xs text-gray-500">
            Last updated: {lastUpdated.toLocaleTimeString()}
          </p>
        )}

      </div>
    </main>
  );
}