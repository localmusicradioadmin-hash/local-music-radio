"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";

import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";

import { auth } from "../../lib/firebase";

type SessionError = Error & {
  status?: number;
};

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (currentUser) => {
        setUser(currentUser);
        setChecking(false);
      }
    );

    return () => unsubscribe();
  }, []);

  // CREATE WEBSITE SESSION

  async function createWebsiteSession(currentUser: User) {
    const idToken = await currentUser.getIdToken(true);

    const response = await fetch("/api/auth/session", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      credentials: "same-origin",
      cache: "no-store",
      body: JSON.stringify({ idToken }),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));

      const error = new Error(
        typeof data.error === "string"
          ? data.error
          : "Unable to create website session."
      ) as SessionError;

      error.status = response.status;

      throw error;
    }
  }

  // ENTER RADIO AFTER SESSION CREATION

  function enterRadio() {
    window.location.replace("/");
  }

  // SIGN IN

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (loading) return;

    setLoading(true);
    setMessage("");

    try {
      const credential = await signInWithEmailAndPassword(
        auth,
        email.trim(),
        password
      );

      await createWebsiteSession(credential.user);

      setPassword("");

      enterRadio();
    } catch (error: unknown) {
      console.error("Login failed:", error);

      const code =
        typeof error === "object" &&
        error !== null &&
        "code" in error
          ? String(error.code)
          : "";

      const sessionError = error as SessionError;

      if (sessionError.status) {
        setMessage(sessionError.message);
      } else {
        switch (code) {
          case "auth/invalid-email":
            setMessage("Please enter a valid email address.");
            break;

          case "auth/too-many-requests":
            setMessage(
              "Too many login attempts. Please try again later."
            );
            break;

          case "auth/network-request-failed":
            setMessage(
              "Network error. Check your internet connection."
            );
            break;

          case "auth/invalid-credential":
            setMessage(
              "Incorrect email or password. Please try again."
            );
            break;

          default:
            setMessage(
              "Unable to sign in. Please try again."
            );
        }
      }
    } finally {
      setLoading(false);
    }
  }

  // SIGN OUT OF BOTH SYSTEMS

  async function handleLogout() {
    if (loading) return;

    setLoading(true);
    setMessage("");

    let serverLogoutSucceeded = false;
    let firebaseLogoutSucceeded = false;

    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error(
          "Unable to clear the website session."
        );
      }

      serverLogoutSucceeded = true;
    } catch (error) {
      console.error("Website logout failed:", error);
    }

    try {
      await signOut(auth);
      firebaseLogoutSucceeded = true;
    } catch (error) {
      console.error("Firebase logout failed:", error);
    }

    setPassword("");

    if (serverLogoutSucceeded && firebaseLogoutSucceeded) {
      window.location.replace("/");
      return;
    }

    if (!firebaseLogoutSucceeded) {
      setMessage(
        "Firebase sign-out failed. Please try again."
      );
    } else {
      setMessage(
        "Your Firebase account is signed out, but the website session could not be cleared. Please try signing out again."
      );
    }

    setLoading(false);
  }

  // ALREADY SIGNED INTO FIREBASE

  async function handleGoToRadio() {
    if (!user || loading) return;

    setLoading(true);
    setMessage("");

    try {
      await createWebsiteSession(user);

      enterRadio();
    } catch (error) {
      console.error("Website session failed:", error);

      const sessionError = error as SessionError;

      if (sessionError.status === 401) {
        setMessage(
          "Your previous login is too old. Please sign out and sign in again."
        );
      } else {
        setMessage(
          sessionError.message ||
            "Unable to open the radio. Please try again."
        );
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-black p-6 text-white">

      <div className="w-full max-w-md rounded-2xl border border-gray-800 bg-gray-950 p-8">

        <div className="text-center">

          <Link
            href="/"
            className="text-sm text-red-500 hover:underline"
          >
            ← Back to LOCAL MUSIC RADIO
          </Link>

          <h1 className="mt-6 text-3xl font-bold text-red-500">
            SIGN IN
          </h1>

          <p className="mt-3 text-gray-400">
            Your music. Your artists. Your account.
          </p>

        </div>

        {checking ? (

          <p className="mt-8 text-center text-gray-400">
            Checking your account...
          </p>

        ) : user ? (

          <div className="mt-8 text-center">

            <div className="rounded-xl bg-gray-900 p-6">

              <p className="text-lg font-bold text-green-400">
                ACCOUNT RECOGNIZED
              </p>

              <p className="mt-3 text-xl font-semibold">
                {user.displayName || "Music Listener"}
              </p>

              <p className="mt-2 break-all text-sm text-gray-400">
                {user.email}
              </p>

            </div>

            <button
              type="button"
              onClick={() => void handleGoToRadio()}
              disabled={loading}
              className="mt-6 block w-full rounded-lg bg-red-600 px-6 py-3 font-bold hover:bg-red-700 disabled:opacity-50"
            >
              {loading ? "PLEASE WAIT..." : "GO TO RADIO"}
            </button>

            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loading}
              className="mt-3 w-full rounded-lg bg-gray-700 px-6 py-3 font-bold hover:bg-gray-600 disabled:opacity-50"
            >
              SIGN OUT
            </button>

          </div>

        ) : (

          <form
            onSubmit={handleLogin}
            className="mt-8 space-y-5"
          >

            <div>
              <label
                htmlFor="email"
                className="mb-2 block"
              >
                Email Address
              </label>

              <input
                id="email"
                type="email"
                value={email}
                onChange={(event) =>
                  setEmail(event.target.value)
                }
                required
                disabled={loading}
                autoComplete="email"
                className="w-full rounded-lg border border-gray-700 bg-black p-3"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-2 block"
              >
                Password
              </label>

              <input
                id="password"
                type="password"
                value={password}
                onChange={(event) =>
                  setPassword(event.target.value)
                }
                required
                disabled={loading}
                autoComplete="current-password"
                className="w-full rounded-lg border border-gray-700 bg-black p-3"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-red-600 px-6 py-3 font-bold hover:bg-red-700 disabled:opacity-50"
            >
              {loading ? "SIGNING IN..." : "SIGN IN"}
            </button>

            <p className="text-center text-sm text-gray-400">
              Don't have an account?{" "}
              <Link
                href="/register"
                className="font-bold text-red-500 hover:underline"
              >
                Create Account
              </Link>
            </p>

          </form>

        )}

        {message && (
          <p
            role="status"
            className="mt-6 rounded-lg bg-gray-900 p-4 text-center text-sm text-gray-300"
          >
            {message}
          </p>
        )}

      </div>

    </main>
  );
}