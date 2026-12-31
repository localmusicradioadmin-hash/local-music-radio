"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import {
  onAuthStateChanged,
  type User,
} from "firebase/auth";

import {
  collection,
  doc,
  getDoc,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  where,
  type Timestamp,
  type Unsubscribe,
} from "firebase/firestore";

import { auth, db } from "../../lib/firebase";

type Conversation = {
  id: string;
  participants: string[];
};

type Message = {
  id: string;
  senderId: string;
  text: string;
  createdAt: Timestamp | null;
};

type InboxItem = {
  conversationId: string;
  otherUserId: string;
  displayName: string;
  hasPhoto: boolean;
  latestMessage: Message | null;
  lastReadAt: Timestamp | null;
};

const VALID_ID = /^[a-zA-Z0-9_-]{1,256}$/;

function MemberPhoto({
  userId,
  name,
  hasPhoto,
}: {
  userId: string;
  name: string;
  hasPhoto: boolean;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-red-600 bg-gray-800">
      {hasPhoto && !failed ? (
        <img
          src={`/api/listeners/photo/${encodeURIComponent(
            userId
          )}`}
          alt={`${name}'s profile picture`}
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="text-3xl">👤</span>
      )}
    </div>
  );
}

function formatTime(timestamp: Timestamp | null) {
  if (!timestamp?.toDate) return "";

  return timestamp.toDate().toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function InboxPage() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);

  const [conversations, setConversations] =
    useState<Conversation[]>([]);

  const [items, setItems] = useState<InboxItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // CHECK ACCOUNT

  useEffect(() => {
    return onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setChecking(false);
    });
  }, []);

  // WATCH CONVERSATIONS

  useEffect(() => {
    if (!user) {
      setConversations([]);
      setItems([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    const conversationsQuery = query(
      collection(db, "listenerConversations"),
      where("participants", "array-contains", user.uid)
    );

    const unsubscribe = onSnapshot(
      conversationsQuery,
      (snapshot) => {
        const results: Conversation[] =
          snapshot.docs
            .map((item) => ({
              id: item.id,
              participants: item.data().participants,
            }))
            .filter(
              (item) =>
                VALID_ID.test(item.id) &&
                Array.isArray(item.participants) &&
                item.participants.includes(user.uid)
            );

        setConversations(results);
        setLoading(false);
      },
      (err) => {
        console.error("Inbox loading failed:", err);
        setError("Unable to load your inbox.");
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user]);

  // WATCH LATEST MESSAGE IN EACH CONVERSATION

  useEffect(() => {
    if (!user || conversations.length === 0) {
      setItems([]);
      return;
    }

    let active = true;

    const unsubscribers: Unsubscribe[] = [];

    const itemMap = new Map<string, InboxItem>();

    function publishItems() {
      if (!active) return;

      const sorted = Array.from(itemMap.values()).sort(
        (a, b) => {
          const timeA =
            a.latestMessage?.createdAt?.toMillis() || 0;

          const timeB =
            b.latestMessage?.createdAt?.toMillis() || 0;

          return timeB - timeA;
        }
      );

      setItems(sorted);
    }

    for (const conversation of conversations) {
      const otherUserId =
        conversation.participants.find(
          (id) => id !== user.uid
        );

      if (!otherUserId || !VALID_ID.test(otherUserId)) {
        continue;
      }

      const conversationId = conversation.id;

      const item: InboxItem = {
        conversationId,
        otherUserId,
        displayName: "Music Listener",
        hasPhoto: false,
        latestMessage: null,
        lastReadAt: null,
      };

      itemMap.set(conversationId, item);

      // LOAD MEMBER NAME AND PHOTO INFORMATION

      void getDoc(
        doc(db, "listenerProfiles", otherUserId)
      )
        .then((snapshot) => {
          if (!active || !snapshot.exists()) return;

          const profile = snapshot.data();

          item.displayName =
            typeof profile.displayName === "string"
              ? profile.displayName
              : "Music Listener";

          item.hasPhoto =
            typeof profile.photoPath === "string" &&
            profile.photoPath.length > 0;

          publishItems();
        })
        .catch((err) => {
          console.error(
            "Unable to load member profile:",
            err
          );
        });

      // WATCH THE MOST RECENT MESSAGE

      const messagesQuery = query(
        collection(
          db,
          "listenerConversations",
          conversationId,
          "messages"
        ),
        orderBy("createdAt", "asc"),
        limitToLast(1)
      );

      const unsubscribeMessages = onSnapshot(
        messagesQuery,
        (snapshot) => {
          const latest = snapshot.docs[0];

          item.latestMessage = latest
            ? {
                id: latest.id,
                senderId: String(
                  latest.data().senderId || ""
                ),
                text: String(
                  latest.data().text || ""
                ),
                createdAt:
                  latest.data().createdAt || null,
              }
            : null;

          publishItems();
        },
        (err) => {
          console.error(
            "Latest message loading failed:",
            err
          );
          if (active) {
            setError("Unable to load message previews.");
          }
        }
      );

      unsubscribers.push(unsubscribeMessages);

      // WATCH THIS MEMBER'S READ STATUS

      const readStatusRef = doc(
        db,
        "listenerConversations",
        conversationId,
        "readStatus",
        user.uid
      );

      const unsubscribeReadStatus = onSnapshot(
        readStatusRef,
        (snapshot) => {
          item.lastReadAt = snapshot.exists()
            ? snapshot.data().lastReadAt || null
            : null;

          publishItems();
        },
        (err) => {
          console.error(
            "Read status loading failed:",
            err
          );
        }
      );

      unsubscribers.push(unsubscribeReadStatus);
    }

    publishItems();

    return () => {
      active = false;
      unsubscribers.forEach((unsubscribe) =>
        unsubscribe()
      );
    };
  }, [user, conversations]);

  // CHECKING ACCOUNT

  if (checking) {
    return (
      <main className="min-h-screen bg-black p-8 text-white">
        Checking your account...
      </main>
    );
  }

  // SIGNED OUT

  if (!user) {
    return (
      <main className="min-h-screen bg-black p-8 text-center text-white">
        <h1 className="text-3xl font-bold text-red-500">
          INBOX
        </h1>

        <Link
          href="/login"
          className="mt-6 inline-block rounded-lg bg-red-600 px-6 py-3 font-bold"
        >
          SIGN IN
        </Link>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-black px-4 py-8 text-white md:px-10">
      <div className="mx-auto max-w-4xl">

        <Link
          href="/"
          className="text-red-500 hover:underline"
        >
          BACK TO RADIO
        </Link>

        <header className="mt-8">
          <h1 className="text-3xl font-black text-red-500">
            INBOX
          </h1>
        </header>

        {loading ? (
          <p className="mt-10 text-gray-400">
            Loading messages...
          </p>
        ) : error ? (
          <p className="mt-10 text-red-400">
            {error}
          </p>
        ) : items.length === 0 ? (
          <section className="mt-10 rounded-2xl border border-gray-800 bg-gray-950 p-8 text-center">
            <h2 className="text-xl font-bold">
              Your inbox is empty
            </h2>

            <p className="mt-3 text-gray-400">
              Conversations will appear here when you
              exchange messages with other members.
            </p>
          </section>
        ) : (
          <section className="mt-8 space-y-4">

            {items.map((item) => {
              const latest = item.latestMessage;

              const sentByMe =
                latest?.senderId === user.uid;

              const unread =
                latest !== null &&
                !sentByMe &&
                latest.createdAt !== null &&
                (
                  item.lastReadAt === null ||
                  latest.createdAt.toMillis() >
                    item.lastReadAt.toMillis()
                );

              const preview = latest
                ? `${sentByMe ? "You: " : ""}${latest.text}`
                : "No messages yet";

              return (
                <Link
                  key={item.conversationId}
                  href={`/inbox/${encodeURIComponent(
                    item.conversationId
                  )}`}
                  className="flex items-start gap-4 rounded-xl border border-gray-800 bg-gray-950 p-4 transition hover:border-red-600 hover:bg-gray-900"
                >

                  {/* MEMBER PROFILE */}

                  <div className="flex w-20 shrink-0 flex-col items-center text-center">

                    <MemberPhoto
                      userId={item.otherUserId}
                      name={item.displayName}
                      hasPhoto={item.hasPhoto}
                    />

                    <span className="mt-2 w-full truncate text-xs font-semibold">
                      {item.displayName}
                    </span>

                  </div>

                  {/* LATEST MESSAGE PREVIEW */}

                  <div className="min-w-0 flex-1">

                    <div className="flex items-center justify-between gap-3">

                      <span className="text-xs text-gray-500">
                        {formatTime(
                          latest?.createdAt || null
                        )}
                      </span>

                      {unread && (
                        <span className="rounded-full bg-red-600 px-2 py-1 text-[10px] font-bold text-white">
                          NEW
                        </span>
                      )}

                    </div>

                    <div className="mt-3 rounded-xl border border-gray-700 bg-gray-800 p-4">

                      <p className="line-clamp-2 break-words text-sm leading-6 text-white">
                        {preview}
                      </p>

                    </div>

                  </div>

                </Link>
              );
            })}

          </section>
        )}

      </div>
    </main>
  );
}