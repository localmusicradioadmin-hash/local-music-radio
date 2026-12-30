"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

import {
  onAuthStateChanged,
  signOut,
  type User,
} from "firebase/auth";

import { doc, onSnapshot } from "firebase/firestore";
import { getDownloadURL, ref } from "firebase/storage";

import { auth, db, storage } from "../lib/firebase";

type Profile = {
  displayName?: string;
  photoPath?: string;
};

export default function AccountMenu() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);

  const [displayName, setDisplayName] = useState("");
  const [photoURL, setPhotoURL] = useState("");

  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [message, setMessage] = useState("");

  const menuRef = useRef<HTMLDivElement>(null);

  // CHECK AUTHENTICATION AND ADMINISTRATOR ROLE

  useEffect(() => {
    let active = true;
    let authVersion = 0;

    const unsubscribe = onAuthStateChanged(
      auth,
      async (currentUser) => {
        const version = ++authVersion;

        if (!active) return;

        setUser(currentUser);
        setChecking(false);
        setIsAdmin(false);
        setOpen(false);
        setMessage("");

        if (!currentUser) return;

        try {
          const token = await currentUser.getIdTokenResult(
            true
          );

          if (active && version === authVersion) {
            setIsAdmin(token.claims.admin === true);
          }
        } catch (error) {
          console.error(
            "Unable to verify administrator role:",
            error
          );

          if (active && version === authVersion) {
            setIsAdmin(false);
          }
        }
      }
    );

    return () => {
      active = false;
      authVersion++;
      unsubscribe();
    };
  }, []);

  // LOAD LISTENER PROFILE

  useEffect(() => {
    if (!user) {
      setDisplayName("");
      setPhotoURL("");
      return;
    }

    let active = true;
    let photoVersion = 0;

    setDisplayName(user.displayName || "Music Listener");
    setPhotoURL("");

    const unsubscribe = onSnapshot(
      doc(db, "listenerProfiles", user.uid),
      async (snapshot) => {
        const version = ++photoVersion;

        const data = snapshot.exists()
          ? (snapshot.data() as Profile)
          : null;

        setDisplayName(
          data?.displayName ||
            user.displayName ||
            "Music Listener"
        );

        const path = data?.photoPath || "";

        const allowedPaths = [
          `listener-photos/${user.uid}/profile.jpg`,
          `listener-photos/${user.uid}/profile.png`,
          `listener-photos/${user.uid}/profile.webp`,
        ];

        if (!allowedPaths.includes(path)) {
          setPhotoURL("");
          return;
        }

        try {
          const url = await getDownloadURL(
            ref(storage, path)
          );

          if (active && version === photoVersion) {
            setPhotoURL(url);
          }
        } catch (error) {
          console.error(
            "Unable to load account picture:",
            error
          );

          if (active && version === photoVersion) {
            setPhotoURL("");
          }
        }
      },
      (error) => {
        console.error(
          "Unable to load account profile:",
          error
        );
      }
    );

    return () => {
      active = false;
      photoVersion++;
      unsubscribe();
    };
  }, [user]);

  // CLOSE MENU WHEN CLICKING OUTSIDE

  useEffect(() => {
    if (!open) return;

    function handleOutsideClick(event: MouseEvent) {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener(
      "mousedown",
      handleOutsideClick
    );

    document.addEventListener(
      "keydown",
      handleEscape
    );

    return () => {
      document.removeEventListener(
        "mousedown",
        handleOutsideClick
      );

      document.removeEventListener(
        "keydown",
        handleEscape
      );
    };
  }, [open]);

  // SIGN OUT OF WEBSITE SESSION AND FIREBASE

  async function handleSignOut() {
    if (signingOut) return;

    setSigningOut(true);
    setMessage("");

    try {
      // CLEAR SERVER-SIDE SESSION FIRST

      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });

      if (!response.ok) {
        throw new Error(
          "Unable to clear website session."
        );
      }

      // SIGN OUT OF FIREBASE

      await signOut(auth);

      setUser(null);
      setIsAdmin(false);
      setOpen(false);
      setPhotoURL("");
      setDisplayName("");

      // RETURN TO WEBSITE ENTRANCE

      window.location.replace("/");
    } catch (error) {
      console.error("Sign-out failed:", error);

      setMessage(
        "Unable to sign out completely. Please try again."
      );
    } finally {
      setSigningOut(false);
    }
  }

  // CHECKING ACCOUNT

  if (checking) {
    return (
      <div className="text-sm text-gray-400">
        Checking account...
      </div>
    );
  }

  // SIGNED OUT

  if (!user) {
    return (
      <div className="flex flex-wrap items-center gap-3">

        <Link
          href="/login"
          className="rounded-lg border border-gray-600 px-4 py-2 text-sm font-bold hover:bg-gray-800"
        >
          SIGN IN
        </Link>

        <Link
          href="/register"
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-bold hover:bg-red-700"
        >
          CREATE ACCOUNT
        </Link>

      </div>
    );
  }

  // SIGNED IN

  return (
    <div ref={menuRef} className="relative">

      {/* ACCOUNT BUTTON */}

      <button
        type="button"
        onClick={() => setOpen((previous) => !previous)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-controls="lmr-account-dropdown"
        className="flex items-center gap-3 rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 hover:bg-gray-800"
      >

        {/* PROFILE PICTURE */}

        <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border-2 border-red-600 bg-gray-800">

          {photoURL ? (
            <img
              src={photoURL}
              alt="Your profile"
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="text-xl">👤</span>
          )}

        </div>

        {/* ACCOUNT NAME */}

        <span className="max-w-36 truncate text-sm font-bold">
          {displayName}
        </span>

        <span aria-hidden="true">
          {open ? "▲" : "▼"}
        </span>

      </button>

      {/* ACCOUNT DROPDOWN */}

      {open && (
        <div
          id="lmr-account-dropdown"
          className="absolute right-0 z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-gray-700 bg-gray-950 p-3 shadow-xl"
        >

          {/* ACCOUNT DETAILS */}

          <div className="border-b border-gray-800 p-3">

            <p className="truncate font-bold">
              {displayName}
            </p>

            <p className="mt-1 break-all text-xs text-gray-400">
              {user.email}
            </p>

            {isAdmin && (
              <span className="mt-3 inline-block rounded-full border border-red-800 bg-red-950 px-3 py-1 text-xs font-bold text-red-300">
                ADMINISTRATOR
              </span>
            )}

          </div>

          {/* ACCOUNT NAVIGATION */}

          <nav
            aria-label="Account navigation"
            className="mt-2 space-y-1"
          >

            <Link
              href="/profile"
              onClick={() => setOpen(false)}
              className="block rounded-lg px-3 py-3 hover:bg-gray-800"
            >
              👤 MY PROFILE
            </Link>

            <Link
              href="/my-music"
              onClick={() => setOpen(false)}
              className="block rounded-lg px-3 py-3 hover:bg-gray-800"
            >
              ❤️ MY MUSIC
            </Link>

            {/* ADMINISTRATOR ONLY */}

            {isAdmin && (
              <Link
                href="/admin/songs"
                onClick={() => setOpen(false)}
                className="block rounded-lg px-3 py-3 font-bold text-red-400 hover:bg-gray-800"
              >
                🎵 MANAGE SONGS
              </Link>
            )}

            {/* SIGN OUT */}

            <button
              type="button"
              onClick={() => void handleSignOut()}
              disabled={signingOut}
              className="w-full rounded-lg px-3 py-3 text-left text-red-400 hover:bg-gray-800 disabled:opacity-50"
            >
              {signingOut
                ? "SIGNING OUT..."
                : "🚪 SIGN OUT"}
            </button>

          </nav>

          {/* ERROR MESSAGE */}

          {message && (
            <p
              role="status"
              className="mt-3 text-sm text-red-400"
            >
              {message}
            </p>
          )}

        </div>
      )}

    </div>
  );
}