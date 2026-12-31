"use client";

import {
  Suspense,
  use,
  useEffect,
  useState,
} from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import SendMessageButton from "../../../components/SendMessageButton";

type OnlineListener = {
  id: string;
  displayName: string;
  hasPhoto: boolean;
};

type OnlineResponse = {
  listeners: OnlineListener[];
};

type GalleryPhoto = {
  id: string;
  contentType: string;
  createdAt: string | null;
};

type GalleryResponse = {
  userId: string;
  isOwner: boolean;
  count: number;
  photos: GalleryPhoto[];
};

type SharedSong = {
  id: string;
  title: string;
  artistName: string;
  artistId: string | null;
  artwork: string;
  onDemandEnabled: boolean;
};

type LikedSongsResponse = {
  userId: string;
  isOwner: boolean;
  count: number;
  songs: SharedSong[];
};

type MemberProfileProps = {
  params: Promise<{ userId: string }>;
};

const VALID_ID = /^[a-zA-Z0-9_-]{1,128}$/;

function MemberProfileContent({
  params,
}: MemberProfileProps) {
  const { userId } = use(params);
  const router = useRouter();

  const [member, setMember] =
    useState<OnlineListener | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [photoFailed, setPhotoFailed] = useState(false);

  // PHOTO GALLERY

  const [galleryPhotos, setGalleryPhotos] =
    useState<GalleryPhoto[]>([]);

  const [galleryLoading, setGalleryLoading] =
    useState(true);

  const [galleryPrivate, setGalleryPrivate] =
    useState(false);

  const [galleryError, setGalleryError] = useState("");

  const [selectedPhoto, setSelectedPhoto] =
    useState<GalleryPhoto | null>(null);

  // LIKED SONGS

  const [likedSongs, setLikedSongs] =
    useState<SharedSong[]>([]);

  const [songsLoading, setSongsLoading] =
    useState(true);

  const [songsPrivate, setSongsPrivate] =
    useState(false);

  const [songsError, setSongsError] = useState("");

  // ========================================
  // LOAD MEMBER PROFILE
  // ========================================

  useEffect(() => {
    const controller = new AbortController();

    async function loadMember() {
      setLoading(true);
      setError("");
      setMember(null);
      setPhotoFailed(false);

      try {
        const response = await fetch(
          "/api/listeners/online",
          {
            credentials: "same-origin",
            cache: "no-store",
            signal: controller.signal,
          }
        );

        if (response.status === 401) {
          router.replace("/");
          return;
        }

        if (!response.ok) {
          throw new Error(
            "Unable to load member profile."
          );
        }

        const data: OnlineResponse =
          await response.json();

        if (controller.signal.aborted) return;

        const found = Array.isArray(data.listeners)
          ? data.listeners.find(
              (item) => item.id === userId
            )
          : undefined;

        setMember(found || null);
      } catch (err) {
        if (controller.signal.aborted) return;

        console.error(
          "Member profile loading failed:",
          err
        );

        setError(
          "Unable to load this profile."
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadMember();

    return () => controller.abort();
  }, [userId, router]);

  // ========================================
  // LOAD SHARED PHOTO GALLERY
  // ========================================

  useEffect(() => {
    if (!member) {
      setGalleryPhotos([]);
      setGalleryLoading(false);
      return;
    }

    const controller = new AbortController();

    async function loadGallery() {
      setGalleryLoading(true);
      setGalleryPrivate(false);
      setGalleryError("");
      setGalleryPhotos([]);

      try {
        const response = await fetch(
          `/api/listeners/gallery/${encodeURIComponent(
            userId
          )}`,
          {
            credentials: "same-origin",
            cache: "no-store",
            signal: controller.signal,
          }
        );

        if (response.status === 401) {
          router.replace("/");
          return;
        }

        if (response.status === 403) {
          if (!controller.signal.aborted) {
            setGalleryPrivate(true);
          }
          return;
        }

        if (!response.ok) {
          throw new Error(
            "Unable to load photo gallery."
          );
        }

        const data: GalleryResponse =
          await response.json();

        if (controller.signal.aborted) return;

        const validPhotos = Array.isArray(data.photos)
          ? data.photos.filter(
              (photo) =>
                typeof photo.id === "string" &&
                VALID_ID.test(photo.id)
            )
          : [];

        setGalleryPhotos(validPhotos);
      } catch (err) {
        if (controller.signal.aborted) return;

        console.error(
          "Shared gallery loading failed:",
          err
        );

        setGalleryError(
          "Unable to load the photo gallery."
        );
      } finally {
        if (!controller.signal.aborted) {
          setGalleryLoading(false);
        }
      }
    }

    void loadGallery();

    return () => controller.abort();
  }, [member, userId, router]);

  // ========================================
  // LOAD SHARED LIKED SONGS
  // ========================================

  useEffect(() => {
    if (!member) {
      setLikedSongs([]);
      setSongsLoading(false);
      return;
    }

    const controller = new AbortController();

    async function loadLikedSongs() {
      setSongsLoading(true);
      setSongsPrivate(false);
      setSongsError("");
      setLikedSongs([]);

      try {
        const response = await fetch(
          `/api/listeners/liked-songs/${encodeURIComponent(
            userId
          )}`,
          {
            credentials: "same-origin",
            cache: "no-store",
            signal: controller.signal,
          }
        );

        if (response.status === 401) {
          router.replace("/");
          return;
        }

        if (response.status === 403) {
          if (!controller.signal.aborted) {
            setSongsPrivate(true);
          }
          return;
        }

        if (!response.ok) {
          throw new Error(
            "Unable to load shared liked songs."
          );
        }

        const data: LikedSongsResponse =
          await response.json();

        if (controller.signal.aborted) return;

        const safeSongs: SharedSong[] =
          Array.isArray(data.songs)
            ? data.songs.filter(
                (song) =>
                  typeof song.id === "string" &&
                  VALID_ID.test(song.id) &&
                  typeof song.title === "string" &&
                  typeof song.artistName === "string" &&
                  typeof song.artwork === "string" &&
                  typeof song.onDemandEnabled === "boolean"
              )
            : [];

        setLikedSongs(safeSongs);
      } catch (err) {
        if (controller.signal.aborted) return;

        console.error(
          "Shared liked songs loading failed:",
          err
        );

        setSongsError(
          "Unable to load liked songs."
        );
      } finally {
        if (!controller.signal.aborted) {
          setSongsLoading(false);
        }
      }
    }

    void loadLikedSongs();

    return () => controller.abort();
  }, [member, userId, router]);

  // ========================================
  // SECURE GALLERY IMAGE URL
  // ========================================

  function galleryImageURL(photoId: string) {
    return (
      `/api/listeners/gallery/` +
      `${encodeURIComponent(userId)}/photo/` +
      `${encodeURIComponent(photoId)}`
    );
  }

  // ========================================
  // PAGE CONTENT
  // ========================================

  return (
    <main className="min-h-screen bg-black px-4 py-8 text-white md:px-10">

      <div className="mx-auto max-w-3xl">

        {/* BACK BUTTON */}

        <Link
          href="/current-listeners"
          className="font-semibold text-red-500 hover:text-red-400"
        >
          ← BACK TO CURRENT LISTENERS
        </Link>

        {loading ? (
          <p className="mt-12 text-center text-gray-400">
            Loading profile...
          </p>
        ) : error ? (
          <p className="mt-12 text-center text-red-400">
            {error}
          </p>
        ) : !member ? (
          <section className="mt-12 rounded-2xl bg-gray-950 p-8 text-center">

            <h1 className="text-2xl font-bold">
              Profile unavailable
            </h1>

            <p className="mt-4 text-gray-400">
              This member may be offline or has disabled
              online visibility.
            </p>

          </section>
        ) : (
          <section className="mt-12 rounded-2xl border border-gray-800 bg-gray-950 p-6 text-center md:p-8">

            {/* PROFILE HEADER */}

            <h1 className="text-3xl font-black text-red-500">
              PROFILE
            </h1>

            {/* PROFILE PICTURE */}

            <div className="relative mx-auto mt-8 w-fit">

              <div className="flex h-36 w-36 items-center justify-center overflow-hidden rounded-full border-4 border-red-600 bg-gray-800">

                {member.hasPhoto && !photoFailed ? (
                  <img
                    src={`/api/listeners/photo/${encodeURIComponent(
                      member.id
                    )}`}
                    alt={`${member.displayName}'s profile picture`}
                    className="h-full w-full object-cover"
                    onError={() => setPhotoFailed(true)}
                  />
                ) : (
                  <span className="text-6xl">
                    👤
                  </span>
                )}

              </div>

              {/* ONLINE INDICATOR */}

              <span
                className="absolute bottom-2 right-2 h-5 w-5 rounded-full border-4 border-gray-950 bg-green-500"
                aria-label="Online"
              />

            </div>

            {/* MEMBER NAME */}

            <h2 className="mt-6 text-2xl font-bold">
              {member.displayName}
            </h2>

            <p className="mt-3 font-semibold text-green-400">
              ● ONLINE
            </p>

            {/* ========================================
                PHOTO GALLERY
                ======================================== */}

            <div className="mt-10 rounded-xl border border-gray-800 bg-gray-900 p-5 text-left md:p-6">

              <h3 className="text-center text-xl font-bold text-red-500">
                📸 PHOTO GALLERY
              </h3>

              {galleryLoading ? (
                <p className="mt-6 text-center text-gray-400">
                  Loading gallery...
                </p>
              ) : galleryPrivate ? (
                <p className="mt-6 text-center text-gray-400">
                  This member&apos;s photo gallery is private.
                </p>
              ) : galleryError ? (
                <p
                  role="alert"
                  className="mt-6 text-center text-red-400"
                >
                  {galleryError}
                </p>
              ) : galleryPhotos.length === 0 ? (
                <p className="mt-6 text-center text-gray-400">
                  No gallery pictures available.
                </p>
              ) : (
                <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3">

                  {galleryPhotos.map((photo) => (
                    <button
                      key={photo.id}
                      type="button"
                      onClick={() =>
                        setSelectedPhoto(photo)
                      }
                      className="overflow-hidden rounded-xl border border-gray-700 bg-gray-800 transition hover:border-red-500 focus-visible:outline-2 focus-visible:outline-red-500"
                      aria-label="Enlarge gallery picture"
                    >
                      <img
                        src={galleryImageURL(photo.id)}
                        alt="Shared gallery picture"
                        className="h-36 w-full object-cover sm:h-44"
                        loading="lazy"
                      />
                    </button>
                  ))}

                </div>
              )}

            </div>

            {/* ========================================
                SHARED LIKED SONGS
                ======================================== */}

            <div className="mt-6 rounded-xl border border-gray-800 bg-gray-900 p-5 text-left md:p-6">

              <h3 className="text-center text-xl font-bold text-red-500">
                ❤️ LIKED SONGS
              </h3>

              {songsLoading ? (
                <p className="mt-6 text-center text-gray-400">
                  Loading liked songs...
                </p>
              ) : songsPrivate ? (
                <p className="mt-6 text-center text-gray-400">
                  This member&apos;s liked songs are private.
                </p>
              ) : songsError ? (
                <p
                  role="alert"
                  className="mt-6 text-center text-red-400"
                >
                  {songsError}
                </p>
              ) : likedSongs.length === 0 ? (
                <p className="mt-6 text-center text-gray-400">
                  No liked songs available.
                </p>
              ) : (
                <div className="mt-6 space-y-4">

                  {likedSongs.map((song) => (
                    <article
                      key={song.id}
                      className="flex items-center gap-4 rounded-xl border border-gray-700 bg-gray-950 p-3 sm:p-4"
                    >

                      {/* SONG ARTWORK */}

                      <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gray-800 sm:h-20 sm:w-20">

                        {song.artwork ? (
                          <img
                            src={song.artwork}
                            alt={`${song.title} artwork`}
                            className="h-full w-full object-contain"
                            loading="lazy"
                          />
                        ) : (
                          <span
                            aria-hidden="true"
                            className="text-3xl"
                          >
                            🎵
                          </span>
                        )}

                      </div>

                      {/* SONG DETAILS */}

                      <div className="min-w-0 flex-1">

                        <h4 className="break-words font-bold text-white">
                          {song.title}
                        </h4>

                        <p className="mt-1 text-sm text-gray-400">
                          {song.artistName}
                        </p>

                        <p className="mt-2 text-xs text-gray-500">
                          {song.onDemandEnabled
                            ? "Approved for personal playback"
                            : "Personal playback unavailable"}
                        </p>

                      </div>

                    </article>
                  ))}

                </div>
              )}

              <p className="mt-5 text-center text-xs text-gray-500">
                Liked songs are displayed only when sharing
                is permitted by the member.
              </p>

            </div>

            {/* ========================================
                PRIVATE MESSAGING
                ======================================== */}

            <div className="mt-6 rounded-xl border border-gray-800 bg-gray-900 p-6">

              <h3 className="text-xl font-bold">
                💬 PRIVATE MESSAGES
              </h3>

              <p className="mt-3 text-sm text-gray-400">

              </p>

              <SendMessageButton
                recipientId={member.id}
                recipientName={member.displayName}
              />

            </div>

          </section>
        )}

      </div>

      {/* ========================================
          ENLARGED GALLERY PHOTO
          ======================================== */}

      {selectedPhoto && member && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Gallery photo viewer"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 p-4"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setSelectedPhoto(null);
            }
          }}
        >

          <div className="w-full max-w-4xl">

            <div className="mb-4 text-right">

              <button
                type="button"
                autoFocus
                onClick={() =>
                  setSelectedPhoto(null)
                }
                className="rounded-lg bg-red-600 px-5 py-3 font-bold hover:bg-red-700"
              >
                ✕ CLOSE
              </button>

            </div>

            <img
              src={galleryImageURL(selectedPhoto.id)}
              alt="Enlarged gallery picture"
              className="mx-auto max-h-[75vh] max-w-full rounded-xl object-contain"
            />

          </div>

        </div>
      )}

    </main>
  );
}

// ========================================
// SUSPENSE WRAPPER
// ========================================

export default function MemberProfilePage({
  params,
}: MemberProfileProps) {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-[70vh] items-center justify-center bg-black p-6 text-white">
          <p className="text-gray-400">
            Loading profile...
          </p>
        </main>
      }
    >
      <MemberProfileContent params={params} />
    </Suspense>
  );
}
