"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { onAuthStateChanged } from "firebase/auth";

import { auth } from "../lib/firebase";

type OnlineListener = {
  id: string;
  displayName: string;
  hasPhoto: boolean;
};

export default function CurrentListenersSection() {
  const [signedIn, setSignedIn] = useState(false);
  const [listeners, setListeners] = useState<OnlineListener[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    return onAuthStateChanged(auth, (user) => {
      setSignedIn(Boolean(user));

      if (!user) {
        setListeners([]);
        setLoading(false);
      }
    });
  }, []);

  useEffect(() => {
    if (!signedIn) return;

    let active = true;

    async function loadListeners() {
      try {
        const response = await fetch(
          "/api/listeners/online",
          {
            credentials: "same-origin",
            cache: "no-store",
          }
        );

        if (!response.ok) {
          if (active) setLoading(false);
          return;
        }

        const data = await response.json();

        if (!active) return;

        const safeListeners: OnlineListener[] =
          Array.isArray(data.listeners)
            ? data.listeners.filter(
                (listener: OnlineListener) =>
                  typeof listener.id === "string" &&
                  typeof listener.displayName === "string" &&
                  typeof listener.hasPhoto === "boolean"
              )
            : [];

        setListeners(safeListeners);
      } catch (error) {
        console.error(
          "Unable to load online members:",
          error
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadListeners();

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadListeners();
      }
    }, 15000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [signedIn]);

  if (!signedIn || loading || listeners.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Online members"
      className="border-b border-gray-800 bg-gray-950 px-4 py-3"
    >
      <div className="mx-auto flex max-w-7xl justify-end">

        {/* RIGHT-ALIGNED SCROLLING LIST */}

        <div className="w-full max-w-xl overflow-x-auto overscroll-x-contain pb-2">

          <div className="flex w-max min-w-full justify-end gap-5">

            {listeners.map((listener) => (
              <Link
                key={listener.id}
                href={`/current-listeners/${encodeURIComponent(
                  listener.id
                )}`}
                prefetch={false}
                className="flex w-20 shrink-0 flex-col items-center text-center transition hover:opacity-80 focus-visible:rounded-lg focus-visible:outline-2 focus-visible:outline-red-500"
                aria-label={`View ${listener.displayName}'s profile`}
              >

                {/* CIRCULAR PROFILE PICTURE */}

                <div className="relative">

                  <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-full border-2 border-red-600 bg-gray-800">

                    {listener.hasPhoto ? (
                      <img
                        src={`/api/listeners/photo/${encodeURIComponent(
                          listener.id
                        )}`}
                        alt=""
                        className="h-full w-full object-cover"
                        onError={(event) => {
                          event.currentTarget.style.display = "none";
                        }}
                      />
                    ) : (
                      <span className="text-2xl">
                        👤
                      </span>
                    )}

                  </div>

                  {/* ONLINE DOT */}

                  <span
                    className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-gray-950 bg-green-500"
                    aria-hidden="true"
                  />

                </div>

                {/* DISPLAY NAME */}

                <span className="mt-2 w-full truncate text-xs font-semibold text-gray-200">
                  {listener.displayName}
                </span>

              </Link>
            ))}

          </div>

        </div>

      </div>
    </section>
  );
}