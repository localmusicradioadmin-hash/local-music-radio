"use client";

import {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  onAuthStateChanged,
  type User,
} from "firebase/auth";

import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";

import { auth, db } from "../lib/firebase";

type MessageReadTrackerProps = {
  conversationId: string;
  latestIncomingMessageId?: string;
  latestIncomingMessageTime?: number;
  enabled?: boolean;
};

const VALID_ID = /^[a-zA-Z0-9_-]{1,256}$/;

export default function MessageReadTracker({
  conversationId,
  latestIncomingMessageId,
  latestIncomingMessageTime,
  enabled = true,
}: MessageReadTrackerProps) {
  const [user, setUser] = useState<User | null>(null);

  const lastMarkedRef = useRef("");
  const writingRef = useRef(false);

  // CHECK AUTHENTICATION

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (currentUser) => {
        setUser(currentUser);
        lastMarkedRef.current = "";
      }
    );

    return () => unsubscribe();
  }, []);

  // MARK INCOMING MESSAGES AS READ

  useEffect(() => {
    if (
      !enabled ||
      !user ||
      !VALID_ID.test(conversationId) ||
      !latestIncomingMessageId ||
      !Number.isFinite(latestIncomingMessageTime) ||
      !latestIncomingMessageTime
    ) {
      return;
    }

    const marker = [
      user.uid,
      conversationId,
      latestIncomingMessageId,
    ].join(":");

    if (
      lastMarkedRef.current === marker ||
      writingRef.current
    ) {
      return;
    }

    let cancelled = false;

    async function markAsRead() {
      if (document.visibilityState !== "visible") {
        return;
      }

      writingRef.current = true;

      try {
        // Verify the user belongs to this conversation.

        const conversationRef = doc(
          db,
          "listenerConversations",
          conversationId
        );

        const conversationSnapshot =
          await getDoc(conversationRef);

        if (
          !conversationSnapshot.exists() ||
          !Array.isArray(
            conversationSnapshot.data().participants
          ) ||
          !conversationSnapshot
            .data()
            .participants.includes(user!.uid)
        ) {
          return;
        }

        if (cancelled) return;

        // Each member owns their own read-status record.

        const readStatusRef = doc(
          db,
          "listenerConversations",
          conversationId,
          "readStatus",
          user!.uid
        );

        const existing = await getDoc(readStatusRef);

        if (cancelled) return;

        if (existing.exists()) {
          await updateDoc(readStatusRef, {
            lastReadAt: serverTimestamp(),
          });
        } else {
          await setDoc(readStatusRef, {
            lastReadAt: serverTimestamp(),
          });
        }

        if (!cancelled) {
          lastMarkedRef.current = marker;
        }
      } catch (error) {
        console.error(
          "Unable to mark messages as read:",
          error
        );
      } finally {
        writingRef.current = false;
      }
    }

    void markAsRead();

    return () => {
      cancelled = true;
    };
  }, [
    user,
    conversationId,
    latestIncomingMessageId,
    latestIncomingMessageTime,
    enabled,
  ]);

  // THIS COMPONENT DOES NOT DISPLAY ANY UI

  return null;
}