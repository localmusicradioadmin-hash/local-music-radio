"use client";

import { useEffect, useState } from "react";

import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";

import { auth } from "../../lib/firebase";

type AccountRole = "admin" | "listener" | "signed-out";

export default function AdminPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<AccountRole>("signed-out");

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  // ========================================
  // CHECK AUTHENTICATION AND ADMIN ROLE
  // ========================================

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      async (currentUser) => {
        setLoading(true);
        setUser(currentUser);

        if (!currentUser) {
          setRole("signed-out");
          setLoading(false);
          return;
        }

        try {
          // Refresh token to get the latest admin claim.
          const tokenResult =
            await currentUser.getIdTokenResult(true);

          if (tokenResult.claims.admin === true) {
            setRole("admin");
          } else {
            setRole("listener");
          }
        } catch (error) {
          console.error("Role verification failed:", error);
          setRole("listener");
          setMessage("Unable to verify account permissions.");
        } finally {
          setLoading(false);
        }
      },
      (error) => {
        console.error("Authentication error:", error);
        setRole("signed-out");
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  // ========================================
  // LOGIN
  // ========================================

  const handleLogin = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    setBusy(true);
    setMessage("");

    try {
      const credential = await signInWithEmailAndPassword(
        auth,
        email.trim(),
        password
      );

      const tokenResult =
        await credential.user.getIdTokenResult(true);

      setUser(credential.user);

      if (tokenResult.claims.admin === true) {
        setRole("admin");
        setMessage("Administrator verified!");
      } else {
        setRole("listener");
        setMessage("Signed in as a listener.");
      }

      setPassword("");
    } catch (error) {
      console.error("Login failed:", error);
      setMessage("Login failed. Check your credentials.");
    } finally {
      setBusy(false);
    }
  };

  // ========================================
  // LOGOUT
  // ========================================

  const handleLogout = async () => {
    setBusy(true);
    setMessage("");

    try {
      await signOut(auth);

      setUser(null);
      setRole("signed-out");
      setMessage("Signed out successfully.");
    } catch (error) {
      console.error("Logout failed:", error);
      setMessage("Unable to sign out.");
    } finally {
      setBusy(false);
    }
  };

  // ========================================
  // PAGE DESIGN
  // ========================================

  return (
    <main className="flex min-h-screen items-center justify-center bg-black p-6 text-white">

      <section className="w-full max-w-lg rounded-2xl border border-gray-800 bg-gray-950 p-8 shadow-xl">

        {/* HEADER */}

        <div className="mb-8 text-center">

          <p className="text-sm font-bold tracking-widest text-red-500">
            LOCAL MUSIC RADIO
          </p>

          <h1 className="mt-3 text-3xl font-bold">
            LMR CONTROL CENTER
          </h1>

          <p className="mt-3 text-gray-400">
            Secure Account Access
          </p>

        </div>

        {/* LOADING */}

        {loading ? (

          <p className="text-center text-gray-400">
            Verifying your account...
          </p>

        ) : role === "admin" && user ? (

          // ========================================
          // ADMINISTRATOR VIEW
          // ========================================

          <div className="space-y-6">

            <div className="rounded-xl border border-green-700 bg-green-950 p-6 text-center">

              <p className="text-xl font-bold text-green-400">
                ✅ ADMINISTRATOR VERIFIED
              </p>

              <p className="mt-3 break-all text-gray-300">
                {user.email}
              </p>

              <p className="mt-4 text-sm text-gray-400">
                Your Firebase administrator role has been verified.
              </p>

            </div>

            {/* DASHBOARD PREVIEW */}

            <div className="grid gap-3 sm:grid-cols-2">

              {[
                "🎤 Manage Artists",
                "🎵 Manage Songs",
                "💿 Manage Releases",
                "📻 Manage Stations",
                "🌎 Add Cities",
                "📊 Listener Statistics",
              ].map((item) => (

                <div
                  key={item}
                  className="rounded-lg border border-gray-700 bg-gray-900 p-4 text-center font-semibold"
                >
                  {item}
                </div>

              ))}

            </div>

            <p className="text-center text-xs text-gray-500">
              Dashboard management tools are coming next.
            </p>

            <button
              type="button"
              onClick={handleLogout}
              disabled={busy}
              className="w-full rounded-lg bg-red-600 px-6 py-3 font-bold hover:bg-red-700 disabled:opacity-50"
            >
              SIGN OUT
            </button>

          </div>

        ) : role === "listener" && user ? (

          // ========================================
          // LISTENER VIEW
          // ========================================

          <div className="space-y-5 text-center">

            <div className="rounded-xl bg-gray-900 p-6">

              <p className="text-xl font-bold text-yellow-400">
                LISTENER ACCOUNT
              </p>

              <p className="mt-3 break-all text-gray-300">
                {user.email}
              </p>

              <p className="mt-4 text-sm text-gray-400">
                This account does not have administrator access.
              </p>

            </div>

            <button
              type="button"
              onClick={handleLogout}
              disabled={busy}
              className="w-full rounded-lg bg-red-600 px-6 py-3 font-bold"
            >
              SIGN OUT
            </button>

          </div>

        ) : (

          // ========================================
          // LOGIN FORM
          // ========================================

          <form
            onSubmit={handleLogin}
            className="space-y-5"
          >

            <div>

              <label
                htmlFor="email"
                className="mb-2 block text-sm font-semibold"
              >
                Email Address
              </label>

              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) =>
                  setEmail(event.target.value)
                }
                className="w-full rounded-lg border border-gray-700 bg-gray-900 p-3 text-white focus:border-red-500 focus:outline-none"
              />

            </div>

            <div>

              <label
                htmlFor="password"
                className="mb-2 block text-sm font-semibold"
              >
                Password
              </label>

              <input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) =>
                  setPassword(event.target.value)
                }
                className="w-full rounded-lg border border-gray-700 bg-gray-900 p-3 text-white focus:border-red-500 focus:outline-none"
              />

            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-red-600 px-6 py-3 font-bold hover:bg-red-700 disabled:opacity-50"
            >
              {busy ? "SIGNING IN..." : "SIGN IN"}
            </button>

          </form>

        )}

        {/* STATUS MESSAGE */}

        {message && (
          <p
            role="status"
            className="mt-6 text-center text-sm text-gray-300"
          >
            {message}
          </p>
        )}

        {/* BACK HOME */}

        <div className="mt-8 border-t border-gray-800 pt-5 text-center">

          <a
            href="/"
            className="text-sm text-red-500 hover:underline"
          >
            ← BACK TO LOCAL MUSIC RADIO
          </a>

        </div>

      </section>

    </main>
  );
}