"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";

import { auth } from "../../lib/firebase";

export default function LoginPage() {
  const router = useRouter();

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

  async function createWebsiteSession(
    currentUser: User
  ) {
    const idToken = await currentUser.getIdToken(true);

    const response = await fetch("/api/auth/session", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      credentials: "same-origin",
      body: JSON.stringify({ idToken }),
    });

    if (!response.ok) {
      throw new Error("Unable to create website session.");
    }
  }

  async function handleLogin(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (loading) return;

    setLoading(true);
    setMessage("");

    try {
      const result = await signInWithEmailAndPassword(
        auth,
        email.trim(),
        password
      );

      await createWebsiteSession(result.user);

      setPassword("");
      setMessage("Signed in successfully!");

      router.replace("/");
      router.refresh();
    } catch (error: unknown) {
      console.error("Login failed:", error);

      const code =
        typeof error === "object" &&
        error !== null &&
        "code" in error
          ? String(error.code)
          : "";

      switch (code) {
        case "auth/invalid-email":
          setMessage("Please enter a valid email address.");
          break;

        case "auth/too-many-requests":
          setMessage(
            "Too many attempts. Please try again later."
          );
          break;

        case "auth/network-request-failed":
          setMessage(
            "Network error. Check your connection."
          );
          break;

        default:
          setMessage(
            "Unable to sign in. Check your credentials and try again."
          );
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    if (loading) return;

    setLoading(true);
    setMessage("");

    try {
      await signOut(auth);

      setPassword("");
      setMessage("You have signed out successfully.");
    } catch (error) {
      console.error("Logout failed:", error);
      setMessage("Unable to sign out. Please try again.");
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
            LISTENER LOGIN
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
                YOU ARE SIGNED IN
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
              disabled={loading}
              onClick={async () => {
                setLoading(true);
                setMessage("");

                try {
                  await createWebsiteSession(user);
                  router.replace("/");
                  router.refresh();
                } catch {
                  setMessage(
                    "Please sign out and sign in again to refresh your session."
                  );
                } finally {
                  setLoading(false);
                }
              }}
              className="mt-6 block w-full rounded-lg bg-red-600 px-6 py-3 font-bold hover:bg-red-700 disabled:opacity-50"
            >
              GO TO RADIO
            </button>

            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loading}
              className="mt-3 w-full rounded-lg bg-gray-700 px-6 py-3 font-bold hover:bg-gray-600 disabled:opacity-50"
            >
              {loading ? "PLEASE WAIT..." : "SIGN OUT"}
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
            className="mt-6 text-center text-sm text-gray-300"
          >
            {message}
          </p>
        )}

      </div>

    </main>
  );
}