"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import {
  createUserWithEmailAndPassword,
  updateProfile,
} from "firebase/auth";

import { auth } from "../../lib/firebase";

export default function RegisterPage() {
  const router = useRouter();

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);

  async function handleRegister(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (loading) return;

    setMessage("");
    setSuccess(false);

    const name = displayName.trim();
    const userEmail = email.trim();

    if (name.length < 2 || name.length > 50) {
      setMessage(
        "Display name must be between 2 and 50 characters."
      );
      return;
    }

    if (password.length < 6) {
      setMessage(
        "Password must contain at least 6 characters."
      );
      return;
    }

    if (password !== confirmPassword) {
      setMessage("Passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      // CREATE FIREBASE ACCOUNT

      const result = await createUserWithEmailAndPassword(
        auth,
        userEmail,
        password
      );

      await updateProfile(result.user, {
        displayName: name,
      });

      // CREATE SECURE WEBSITE SESSION

      const idToken = await result.user.getIdToken(true);

      const response = await fetch("/api/auth/session", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "same-origin",
        body: JSON.stringify({ idToken }),
      });

      if (!response.ok) {
        throw new Error(
          "Account created, but website session failed."
        );
      }

      setSuccess(true);
      setPassword("");
      setConfirmPassword("");

      setMessage(
        "Account created successfully! Welcome to LOCAL MUSIC RADIO."
      );

      router.replace("/");
      router.refresh();
    } catch (error: unknown) {
      console.error("Registration failed:", error);

      const code =
        typeof error === "object" &&
        error !== null &&
        "code" in error
          ? String(error.code)
          : "";

      switch (code) {
        case "auth/email-already-in-use":
          setMessage(
            "An account already exists with this email."
          );
          break;

        case "auth/invalid-email":
          setMessage(
            "Please enter a valid email address."
          );
          break;

        case "auth/weak-password":
          setMessage(
            "Please choose a stronger password."
          );
          break;

        case "auth/operation-not-allowed":
          setMessage(
            "Email registration is not enabled."
          );
          break;

        case "auth/network-request-failed":
          setMessage(
            "Network error. Please try again."
          );
          break;

        default:
          setMessage(
            "Unable to complete registration. Please try signing in."
          );
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-black p-6 text-white">

      <div className="w-full max-w-md rounded-2xl border border-gray-800 bg-gray-950 p-8">

        <div className="mb-8 text-center">

          <Link
            href="/"
            className="text-sm text-red-500 hover:underline"
          >
            ← Back to LOCAL MUSIC RADIO
          </Link>

          <h1 className="mt-6 text-3xl font-bold text-red-500">
            CREATE ACCOUNT
          </h1>

          <p className="mt-3 text-gray-400">
            Join your local music community.
          </p>

        </div>

        {!success ? (
          <form
            onSubmit={handleRegister}
            className="space-y-5"
          >

            <div>
              <label
                htmlFor="displayName"
                className="mb-2 block"
              >
                Display Name
              </label>

              <input
                id="displayName"
                type="text"
                value={displayName}
                onChange={(event) =>
                  setDisplayName(event.target.value)
                }
                required
                minLength={2}
                maxLength={50}
                disabled={loading}
                autoComplete="nickname"
                className="w-full rounded-lg border border-gray-700 bg-black p-3"
              />
            </div>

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
                minLength={6}
                disabled={loading}
                autoComplete="new-password"
                className="w-full rounded-lg border border-gray-700 bg-black p-3"
              />
            </div>

            <div>
              <label
                htmlFor="confirmPassword"
                className="mb-2 block"
              >
                Confirm Password
              </label>

              <input
                id="confirmPassword"
                type="password"
                value={confirmPassword}
                onChange={(event) =>
                  setConfirmPassword(event.target.value)
                }
                required
                disabled={loading}
                autoComplete="new-password"
                className="w-full rounded-lg border border-gray-700 bg-black p-3"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-red-600 px-6 py-3 font-bold hover:bg-red-700 disabled:opacity-50"
            >
              {loading
                ? "CREATING ACCOUNT..."
                : "CREATE ACCOUNT"}
            </button>

          </form>
        ) : (
          <div className="rounded-xl bg-green-950 p-5 text-center">

            <p className="font-bold text-green-400">
              ACCOUNT CREATED!
            </p>

            <p className="mt-3 text-gray-300">
              You're signed in and ready to explore LOCAL MUSIC RADIO.
            </p>

            <Link
              href="/"
              className="mt-5 inline-block rounded-lg bg-red-600 px-6 py-3 font-bold"
            >
              GO TO RADIO
            </Link>

          </div>
        )}

        {message && (
          <p
            role="status"
            className="mt-5 text-center text-sm text-gray-300"
          >
            {message}
          </p>
        )}

        <p className="mt-8 text-center text-sm text-gray-500">
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-bold text-red-500 hover:underline"
          >
            SIGN IN
          </Link>
        </p>

      </div>
    </main>
  );
}