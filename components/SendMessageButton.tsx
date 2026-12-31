"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import {
  onAuthStateChanged,
  type User,
} from "firebase/auth";

import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";

import { auth, db } from "../lib/firebase";

type Props = {
  recipientId: string;
  recipientName?: string;
};

const VALID_ID = /^[a-zA-Z0-9_-]{1,128}$/;

export default function SendMessageButton({
  recipientId,
  recipientName = "this member",
}: Props) {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [allowed, setAllowed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    return onAuthStateChanged(auth, setUser);
  }, []);

  async function checkAvailability() {
    const response = await fetch(
      `/api/listeners/message-availability?recipientId=${encodeURIComponent(
        recipientId
      )}`,
      {
        credentials: "same-origin",
        cache: "no-store",
      }
    );

    if (!response.ok) return false;

    const data = await response.json();
    return data.allowed === true;
  }

  useEffect(() => {
    if (
      !user ||
      user.uid === recipientId ||
      !VALID_ID.test(recipientId)
    ) {
      setAllowed(false);
      return;
    }

    let active = true;

    async function refreshAvailability() {
      try {
        const available = await checkAvailability();
        if (active) setAllowed(available);
      } catch {
        if (active) setAllowed(false);
      }
    }

    void refreshAvailability();

    const timer = window.setInterval(
      () => void refreshAvailability(),
      15000
    );

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [user, recipientId]);

  async function handleSendMessage() {
    if (!user || loading || !allowed) return;

    setLoading(true);
    setMessage("");

    try {
      if (!(await checkAvailability())) {
        setAllowed(false);
        return;
      }

      const participants = [
        user.uid,
        recipientId,
      ].sort();

      const conversationId = participants.join("__");

      const conversationRef = doc(
        db,
        "listenerConversations",
        conversationId
      );

      // Attempt to create the conversation.
      // Firestore rules prevent unauthorized writes.

      try {
        await setDoc(conversationRef, {
          participants,
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        // If creation failed, check whether
        // an existing valid conversation is present.

        const snapshot = await getDoc(conversationRef);

        if (!snapshot.exists()) {
          throw error;
        }

        const existing = snapshot.data().participants;

        if (
          !Array.isArray(existing) ||
          existing.length !== 2 ||
          !participants.every(
            (id) => existing.includes(id)
          )
        ) {
          throw new Error(
            "Conversation participants do not match."
          );
        }
      }

      router.push(
        `/inbox/${encodeURIComponent(conversationId)}`
      );
    } catch (error) {
      console.error(
        "Unable to open conversation:",
        error
      );

      setMessage(
        `Unable to start a conversation with ${recipientName}.`
      );
    } finally {
      setLoading(false);
    }
  }

  if (
    !user ||
    user.uid === recipientId ||
    !allowed
  ) {
    return null;
  }

  return (
    <div className="mt-6">
      <button
        type="button"
        onClick={() => void handleSendMessage()}
        disabled={loading}
        className="w-full rounded-xl bg-red-600 px-6 py-4 font-bold text-white hover:bg-red-700 disabled:opacity-50"
      >
        {loading
          ? "OPENING CONVERSATION..."
          : "💬 SEND MESSAGE"}
      </button>

      {message && (
        <p
          role="status"
          className="mt-3 text-center text-sm text-red-400"
        >
          {message}
        </p>
      )}
    </div>
  );
}