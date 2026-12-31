"use client";

import {
  Suspense,
  use,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import {
  onAuthStateChanged,
  type User,
} from "firebase/auth";

import {
  addDoc,
  collection,
  doc,
  getDoc,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  type Timestamp,
} from "firebase/firestore";

import { auth, db } from "../../../lib/firebase";

import MessageReadTracker from "../../../components/MessageReadTracker";

type Conversation = {
  participants: string[];
};

type Message = {
  id: string;
  senderId: string;
  text: string;
  createdAt?: Timestamp;
};

type PageProps = {
  params: Promise<{ conversationId: string }>;
};

const VALID_ID = /^[a-zA-Z0-9_-]{1,256}$/;

function ConversationContent({ params }: PageProps) {
  const { conversationId } = use(params);
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);

  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);

  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");

  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const bottomRef = useRef<HTMLDivElement>(null);

  // CHECK AUTHENTICATION

  useEffect(() => {
    return onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setChecking(false);
    });
  }, []);

  // VERIFY CONVERSATION MEMBERSHIP

  useEffect(() => {
    if (!user) {
      setAuthorized(false);
      setLoading(false);
      return;
    }

    let active = true;

    async function verifyConversation() {
      setLoading(true);
      setAuthorized(false);
      setError("");

      if (!VALID_ID.test(conversationId)) {
        setError("Invalid conversation.");
        setLoading(false);
        return;
      }

      try {
        const snapshot = await getDoc(
          doc(db, "listenerConversations", conversationId)
        );

        if (!active) return;

        if (!snapshot.exists()) {
          setError("Conversation not found.");
          return;
        }

        const data = snapshot.data() as Conversation;

        if (
          !Array.isArray(data.participants) ||
          !data.participants.includes(user!.uid)
        ) {
          setError("You cannot access this conversation.");
          return;
        }

        setAuthorized(true);
      } catch (err) {
        console.error(
          "Conversation verification failed:",
          err
        );

        if (active) {
          setError("Unable to open this conversation.");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void verifyConversation();

    return () => {
      active = false;
    };
  }, [user, conversationId]);

  // RECEIVE MESSAGES IN REAL TIME

  useEffect(() => {
    if (!user || !authorized) {
      setMessages([]);
      return;
    }

    const messagesQuery = query(
      collection(
        db,
        "listenerConversations",
        conversationId,
        "messages"
      ),
      orderBy("createdAt", "asc"),
      limitToLast(100)
    );

    const unsubscribe = onSnapshot(
      messagesQuery,
      (snapshot) => {
        setMessages(
          snapshot.docs.map((item) => ({
            id: item.id,
            senderId: String(item.data().senderId || ""),
            text: String(item.data().text || ""),
            createdAt: item.data().createdAt,
          }))
        );
      },
      (err) => {
        console.error("Message loading failed:", err);
        setError("Unable to load messages.");
      }
    );

    return () => unsubscribe();
  }, [user, authorized, conversationId]);

  // IDENTIFY LATEST INCOMING MESSAGE

  const latestIncomingMessage = useMemo(() => {
    if (!user || !authorized) return null;

    for (let i = messages.length - 1; i >= 0; i--) {
      const message = messages[i];

      if (
        message.senderId !== user.uid &&
        message.createdAt?.toMillis
      ) {
        return message;
      }
    }

    return null;
  }, [messages, user, authorized]);

  // SCROLL TO LATEST MESSAGE

  useEffect(() => {
    if (!authorized) return;

    bottomRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  }, [messages, authorized]);

  // SEND PRIVATE MESSAGE

  async function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!user || !authorized || sending) return;

    const messageText = text.trim();

    if (
      messageText.length < 1 ||
      messageText.length > 2000
    ) {
      setError(
        "Messages must be between 1 and 2000 characters."
      );
      return;
    }

    setSending(true);
    setError("");

    try {
      await addDoc(
        collection(
          db,
          "listenerConversations",
          conversationId,
          "messages"
        ),
        {
          senderId: user.uid,
          text: messageText,
          createdAt: serverTimestamp(),
        }
      );

      setText("");
    } catch (err) {
      console.error("Message sending failed:", err);

      setError(
        "Unable to send message. Check messaging permissions."
      );
    } finally {
      setSending(false);
    }
  }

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

        <p>Sign in to view your messages.</p>

        <Link
          href="/login"
          className="mt-5 inline-block rounded-lg bg-red-600 px-6 py-3"
        >
          SIGN IN
        </Link>

      </main>
    );
  }

  return (
    <main className="min-h-screen bg-black p-4 text-white md:p-8">

      {/* AUTOMATIC MESSAGE READ TRACKING */}

      {authorized && latestIncomingMessage && (
        <MessageReadTracker
          conversationId={conversationId}
          latestIncomingMessageId={latestIncomingMessage.id}
          latestIncomingMessageTime={
            latestIncomingMessage.createdAt?.toMillis()
          }
          enabled={authorized}
        />
      )}

      <div className="mx-auto max-w-3xl">

        {/* TOP CONTROLS */}

        <div className="mb-6 flex items-center justify-between">

          <Link
            href="/inbox"
            className="font-semibold text-red-500 hover:underline"
          >
            ← INBOX
          </Link>

          <button
            type="button"
            onClick={() => router.refresh()}
            className="text-sm text-gray-400 hover:text-white"
          >
            REFRESH
          </button>

        </div>

        {/* CONVERSATION CARD */}

        <section className="overflow-hidden rounded-2xl border border-gray-800 bg-gray-950">

          <header className="border-b border-gray-800 p-5">

            <h1 className="text-2xl font-black text-red-500">
              PRIVATE MESSAGES
            </h1>

            <p className="mt-2 text-sm text-gray-400">
              Your conversation is visible only to its members.
            </p>

          </header>

          {loading ? (
            <p className="p-8 text-center text-gray-400">
              Loading conversation...
            </p>
          ) : !authorized ? (
            <p className="p-8 text-center text-gray-400">
              {error || "Conversation unavailable."}
            </p>
          ) : (
            <>

              {/* MESSAGE HISTORY */}

              <div className="max-h-[55vh] min-h-72 space-y-4 overflow-y-auto p-5">

                {messages.length === 0 && (
                  <p className="text-center text-gray-500">
                    No messages yet. Start the conversation!
                  </p>
                )}

                {messages.map((message) => {
                  const mine = message.senderId === user.uid;

                  return (
                    <div
                      key={message.id}
                      className={`flex ${
                        mine
                          ? "justify-end"
                          : "justify-start"
                      }`}
                    >

                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-3 ${
                          mine
                            ? "bg-red-600 text-white"
                            : "bg-gray-800 text-white"
                        }`}
                      >

                        <p className="whitespace-pre-wrap break-words">
                          {message.text}
                        </p>

                        {message.createdAt?.toDate && (
                          <p className="mt-2 text-right text-xs opacity-70">
                            {message.createdAt
                              .toDate()
                              .toLocaleTimeString([], {
                                hour: "numeric",
                                minute: "2-digit",
                              })}
                          </p>
                        )}

                      </div>

                    </div>
                  );
                })}

                <div ref={bottomRef} />

              </div>

              {/* SEND MESSAGE FORM */}

              <form
                onSubmit={handleSend}
                className="border-t border-gray-800 p-4"
              >

                <label
                  htmlFor="message"
                  className="mb-2 block text-sm text-gray-400"
                >
                  Write a message
                </label>

                <div className="flex gap-3">

                  <input
                    id="message"
                    type="text"
                    value={text}
                    onChange={(event) =>
                      setText(event.target.value)
                    }
                    maxLength={2000}
                    disabled={sending}
                    placeholder="Type your message..."
                    className="min-w-0 flex-1 rounded-lg border border-gray-700 bg-black p-3"
                  />

                  <button
                    type="submit"
                    disabled={sending || !text.trim()}
                    className="rounded-lg bg-red-600 px-5 py-3 font-bold hover:bg-red-700 disabled:opacity-50"
                  >
                    {sending ? "SENDING..." : "SEND"}
                  </button>

                </div>

              </form>

            </>
          )}

          {/* ERROR MESSAGE */}

          {error && authorized && (
            <p
              role="alert"
              className="p-4 text-center text-sm text-red-400"
            >
              {error}
            </p>
          )}

        </section>

      </div>

    </main>
  );
}

// SUSPENSE WRAPPER

export default function ConversationPage({
  params,
}: PageProps) {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-black p-8 text-white">
          Loading messages...
        </main>
      }
    >
      <ConversationContent params={params} />
    </Suspense>
  );
}