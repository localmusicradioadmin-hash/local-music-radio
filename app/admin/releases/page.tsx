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
  getDocs,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";

import { auth, db } from "../../../lib/firebase";

import ReleaseArtworkUpload from "../../../components/ReleaseArtworkUpload";

// ========================================
// TYPES
// ========================================

type Artist = {
  id: string;
  name: string;
};

type ReleaseType = "Album" | "Mixtape" | "EP" | "Single";

type Release = {
  id: string;
  artistId: string;
  title: string;
  type: ReleaseType;
  releaseDate: string;
  artwork: string;
  description: string;
  published: boolean;
};

type ReleaseForm = Omit<Release, "id">;

const emptyForm: ReleaseForm = {
  artistId: "",
  title: "",
  type: "Single",
  releaseDate: "",
  artwork: "",
  description: "",
  published: false,
};

// ========================================
// MAIN PAGE
// ========================================

export default function ManageReleasesPage() {
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [checking, setChecking] = useState(true);

  const [artists, setArtists] = useState<Artist[]>([]);
  const [releases, setReleases] = useState<Release[]>([]);

  const [featuredByArtist, setFeaturedByArtist] =
    useState<Record<string, string>>({});

  const [form, setForm] = useState<ReleaseForm>({
    ...emptyForm,
  });

  const [editingId, setEditingId] = useState<string | null>(
    null
  );

  const [featureRelease, setFeatureRelease] = useState(false);

  const [loadingData, setLoadingData] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  // ========================================
  // CHECK ADMINISTRATOR ACCESS
  // ========================================

  useEffect(() => {
    let active = true;

    const unsubscribe = onAuthStateChanged(
      auth,
      async (currentUser) => {
        if (!active) return;

        setChecking(true);
        setUser(currentUser);
        setIsAdmin(false);

        if (!currentUser) {
          setChecking(false);
          return;
        }

        try {
          const token = await currentUser.getIdTokenResult(
            true
          );

          if (active) {
            setIsAdmin(token.claims.admin === true);
          }
        } catch (error) {
          console.error("Admin check failed:", error);

          if (active) {
            setMessage(
              "Unable to verify administrator access."
            );
          }
        } finally {
          if (active) setChecking(false);
        }
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // ========================================
  // LOAD ARTISTS AND RELEASES
  // ========================================

  useEffect(() => {
    if (!isAdmin) {
      setArtists([]);
      setReleases([]);
      setFeaturedByArtist({});
      return;
    }

    let active = true;

    async function loadData() {
      setLoadingData(true);

      try {
        const [artistSnapshot, releaseSnapshot] =
          await Promise.all([
            getDocs(collection(db, "artists")),
            getDocs(collection(db, "releases")),
          ]);

        const artistList: Artist[] = [];
        const featured: Record<string, string> = {};

        artistSnapshot.forEach((item) => {
          const data = item.data();

          artistList.push({
            id: item.id,
            name: data.name || "Unnamed Artist",
          });

          if (typeof data.featuredReleaseId === "string") {
            featured[item.id] = data.featuredReleaseId;
          }
        });

        const releaseList: Release[] =
          releaseSnapshot.docs.map((item) => {
            const data = item.data();

            return {
              id: item.id,
              artistId: data.artistId || "",
              title: data.title || "",
              type: data.type || "Single",
              releaseDate: data.releaseDate || "",
              artwork: data.artwork || "",
              description: data.description || "",
              published: data.published === true,
            };
          });

        artistList.sort((a, b) =>
          a.name.localeCompare(b.name)
        );

        releaseList.sort((a, b) =>
          b.releaseDate.localeCompare(a.releaseDate)
        );

        if (active) {
          setArtists(artistList);
          setReleases(releaseList);
          setFeaturedByArtist(featured);
        }
      } catch (error) {
        console.error("Loading failed:", error);

        if (active) {
          setMessage(
            "Unable to load releases. Check Firestore rules."
          );
        }
      } finally {
        if (active) setLoadingData(false);
      }
    }

    loadData();

    return () => {
      active = false;
    };
  }, [isAdmin]);

  // ========================================
  // UPDATE FORM
  // ========================================

  function updateField<K extends keyof ReleaseForm>(
    field: K,
    value: ReleaseForm[K]
  ) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  }

  // ========================================
  // RESET FORM
  // ========================================

  function resetForm() {
    setForm({ ...emptyForm });
    setEditingId(null);
    setFeatureRelease(false);
  }

  // ========================================
  // EDIT RELEASE
  // ========================================

  function handleEdit(release: Release) {
    setEditingId(release.id);

    setForm({
      artistId: release.artistId,
      title: release.title,
      type: release.type,
      releaseDate: release.releaseDate,
      artwork: release.artwork,
      description: release.description,
      published: release.published,
    });

    setFeatureRelease(
      featuredByArtist[release.artistId] === release.id
    );

    setMessage("");

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }

  // ========================================
  // SAVE RELEASE
  // ========================================

  async function handleSave(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!user || !isAdmin) {
      setMessage("Administrator access required.");
      return;
    }

    if (!form.artistId || !form.title.trim()) {
      setMessage("Select an artist and enter a title.");
      return;
    }

    if (!form.releaseDate) {
      setMessage("Please select a release date.");
      return;
    }

    if (
      !artists.some((artist) => artist.id === form.artistId)
    ) {
      setMessage("Please select a valid artist.");
      return;
    }

    setSaving(true);
    setMessage("");

    try {
      const releaseRef = editingId
        ? doc(db, "releases", editingId)
        : doc(collection(db, "releases"));

      const artistRef = doc(
        db,
        "artists",
        form.artistId
      );

      await runTransaction(db, async (transaction) => {
        // Read documents before making changes.
        const artistSnapshot =
          await transaction.get(artistRef);

        if (!artistSnapshot.exists()) {
          throw new Error("Artist no longer exists.");
        }

        if (editingId) {
          const oldRelease =
            await transaction.get(releaseRef);

          if (!oldRelease.exists()) {
            throw new Error("Release no longer exists.");
          }

          if (
            oldRelease.data().artistId !== form.artistId
          ) {
            throw new Error(
              "Changing a release's artist is not supported. Create a new release instead."
            );
          }
        }

        const releaseData = {
          artistId: form.artistId,
          title: form.title.trim(),
          type: form.type,
          releaseDate: form.releaseDate,
          artwork: form.artwork.trim(),
          description: form.description.trim(),
          published: form.published,
          updatedAt: serverTimestamp(),
          updatedBy: user.uid,
        };

        if (editingId) {
          transaction.update(releaseRef, releaseData);
        } else {
          transaction.set(releaseRef, {
            ...releaseData,
            createdAt: serverTimestamp(),
            createdBy: user.uid,
          });
        }

        // Each artist has one featured release ID.
        const currentFeatured =
          artistSnapshot.data().featuredReleaseId;

        if (featureRelease && form.published) {
          transaction.update(artistRef, {
            featuredReleaseId: releaseRef.id,
            updatedAt: serverTimestamp(),
          });
        } else if (currentFeatured === releaseRef.id) {
          transaction.update(artistRef, {
            featuredReleaseId: null,
            updatedAt: serverTimestamp(),
          });
        }
      });

      // Update the screen after saving.
      const savedRelease: Release = {
        id: releaseRef.id,
        ...form,
        title: form.title.trim(),
        artwork: form.artwork.trim(),
        description: form.description.trim(),
      };

      setReleases((previous) => {
        const remaining = previous.filter(
          (release) => release.id !== releaseRef.id
        );

        return [...remaining, savedRelease].sort(
          (a, b) =>
            b.releaseDate.localeCompare(a.releaseDate)
        );
      });

      setFeaturedByArtist((previous) => {
        const updated = { ...previous };

        if (featureRelease && form.published) {
          updated[form.artistId] = releaseRef.id;
        } else if (
          updated[form.artistId] === releaseRef.id
        ) {
          delete updated[form.artistId];
        }

        return updated;
      });

      setMessage(
        editingId
          ? "Release updated successfully!"
          : "Release created successfully!"
      );

      resetForm();
    } catch (error) {
      console.error("Save failed:", error);

      setMessage(
        error instanceof Error
          ? `Unable to save: ${error.message}`
          : "Unable to save release."
      );
    } finally {
      setSaving(false);
    }
  }

  // ========================================
  // LOADING AND ACCESS CONTROL
  // ========================================

  if (checking) {
    return (
      <main className="min-h-screen bg-black p-10 text-white">
        Checking administrator permissions...
      </main>
    );
  }

  if (!user || !isAdmin) {
    return (
      <main className="min-h-screen bg-black p-10 text-white">
        <h1 className="text-3xl font-bold text-red-500">
          ACCESS DENIED
        </h1>

        <p className="mt-4 text-gray-400">
          Administrator access required.
        </p>

        <Link
          href="/admin"
          className="mt-5 inline-block text-red-500 underline"
        >
          Return to Login
        </Link>
      </main>
    );
  }

  // ========================================
  // PAGE DESIGN
  // ========================================

  return (
    <main className="min-h-screen bg-black p-6 text-white md:p-10">
      <div className="mx-auto max-w-5xl">

        {/* HEADER */}
        <header className="mb-10">
          <Link
            href="/admin"
            className="text-red-500 hover:underline"
          >
            ← Back to Control Center
          </Link>

          <h1 className="mt-6 text-4xl font-bold">
            MANAGE RELEASES
          </h1>

          <p className="mt-3 text-gray-400">
            LOCAL MUSIC RADIO ADMINISTRATOR
          </p>
        </header>

        {/* RELEASE FORM */}
        <section className="rounded-2xl bg-gray-900 p-6">

          <h2 className="mb-6 text-2xl font-bold text-red-500">
            {editingId
              ? "✏️ EDIT RELEASE"
              : "💿 ADD NEW RELEASE"}
          </h2>

          <form
            onSubmit={handleSave}
            className="space-y-5"
          >

            {/* ARTIST */}
            <div>
              <label
                htmlFor="release-artist"
                className="mb-2 block font-semibold"
              >
                Select Artist
              </label>

              <select
                id="release-artist"
                value={form.artistId}
                onChange={(event) =>
                  updateField("artistId", event.target.value)
                }
                disabled={!!editingId}
                required
                className="w-full rounded-lg border border-gray-700 bg-black p-3 disabled:opacity-60"
              >
                <option value="">Choose an artist</option>

                {artists.map((artist) => (
                  <option key={artist.id} value={artist.id}>
                    {artist.name}
                  </option>
                ))}
              </select>
            </div>

            {/* TITLE */}
            <div>
              <label
                htmlFor="release-title"
                className="mb-2 block font-semibold"
              >
                Project Title
              </label>

              <input
                id="release-title"
                value={form.title}
                onChange={(event) =>
                  updateField("title", event.target.value)
                }
                required
                maxLength={150}
                className="w-full rounded-lg border border-gray-700 bg-black p-3"
              />
            </div>

            {/* TYPE */}
            <div>
              <label
                htmlFor="release-type"
                className="mb-2 block font-semibold"
              >
                Project Type
              </label>

              <select
                id="release-type"
                value={form.type}
                onChange={(event) =>
                  updateField(
                    "type",
                    event.target.value as ReleaseType
                  )
                }
                className="w-full rounded-lg border border-gray-700 bg-black p-3"
              >
                <option value="Single">Single</option>
                <option value="EP">EP</option>
                <option value="Mixtape">Mixtape</option>
                <option value="Album">Album</option>
              </select>
            </div>

            {/* RELEASE DATE */}
            <div>
              <label
                htmlFor="release-date"
                className="mb-2 block font-semibold"
              >
                Release Date
              </label>

              <input
                id="release-date"
                type="date"
                value={form.releaseDate}
                onChange={(event) =>
                  updateField(
                    "releaseDate",
                    event.target.value
                  )
                }
                required
                className="w-full rounded-lg border border-gray-700 bg-black p-3"
              />
            </div>

            {/* ARTWORK */}
            <div>
              <label
                htmlFor="release-artwork"
                className="mb-2 block font-semibold"
              >
                Cover Artwork URL
              </label>

              <input
                id="release-artwork"
                value={form.artwork}
                onChange={(event) =>
                  updateField(
                    "artwork",
                    event.target.value
                  )
                }
                placeholder="/artwork/cover-1.jpg"
                className="w-full rounded-lg border border-gray-700 bg-black p-3"
              />

              <p className="mt-2 text-xs text-gray-400">
                Direct artwork uploads will be added next.
              </p>
            </div>

            {editingId && (
  <ReleaseArtworkUpload
    key={editingId}
    releaseId={editingId}
    onUploaded={(url) => {
      updateField("artwork", url);
    }}
  />
)}

            {/* DESCRIPTION */}
            <div>
              <label
                htmlFor="release-description"
                className="mb-2 block font-semibold"
              >
                Promotional Description
              </label>

              <textarea
                id="release-description"
                rows={5}
                value={form.description}
                onChange={(event) =>
                  updateField(
                    "description",
                    event.target.value
                  )
                }
                maxLength={5000}
                className="w-full rounded-lg border border-gray-700 bg-black p-3"
              />
            </div>

            {/* PUBLISH */}
            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={form.published}
                onChange={(event) =>
                  updateField(
                    "published",
                    event.target.checked
                  )
                }
              />

              Publish Release
            </label>

            {/* FEATURE */}
            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={featureRelease}
                onChange={(event) =>
                  setFeatureRelease(event.target.checked)
                }
              />

              ⭐ Feature This Release
            </label>

            <p className="text-sm text-gray-400">
              Featuring a release replaces the artist&apos;s
              previous featured release. Only published
              releases can be featured.
            </p>

            {/* BUTTONS */}
            <div className="flex flex-wrap gap-3">

              <button
                type="submit"
                disabled={saving || loadingData}
                className="rounded-lg bg-red-600 px-6 py-3 font-bold hover:bg-red-700 disabled:opacity-50"
              >
                {saving
                  ? "SAVING..."
                  : editingId
                    ? "💾 SAVE CHANGES"
                    : "➕ ADD RELEASE"}
              </button>

              {editingId && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    resetForm();
                    setMessage("Editing canceled.");
                  }}
                  className="rounded-lg bg-gray-700 px-6 py-3 font-bold"
                >
                  CANCEL EDITING
                </button>
              )}
            </div>
          </form>

          {message && (
            <p
              role="status"
              className="mt-5 text-sm text-gray-300"
            >
              {message}
            </p>
          )}
        </section>

        {/* EXISTING RELEASES */}
        <section className="mt-10">

          <h2 className="mb-6 text-2xl font-bold">
            EXISTING RELEASES
          </h2>

          {loadingData ? (
            <p className="text-gray-400">
              Loading releases...
            </p>
          ) : releases.length === 0 ? (
            <p className="text-gray-400">
              No releases have been added yet.
            </p>
          ) : (
            <div className="grid gap-5 md:grid-cols-2">

              {releases.map((release) => {
                const artist = artists.find(
                  (item) => item.id === release.artistId
                );

                const featured =
                  featuredByArtist[release.artistId] ===
                  release.id;

                return (
                  <article
                    key={release.id}
                    className="rounded-xl bg-gray-900 p-5"
                  >

                    {release.artwork && (
                      <div className="mb-4 flex h-52 items-center justify-center rounded-lg bg-gray-800 p-3">
                        <img
                          src={release.artwork}
                          alt={`${release.title} cover`}
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                    )}

                    <h3 className="text-xl font-bold">
                      {release.title}
                    </h3>

                    <p className="mt-2 text-gray-400">
                      {artist?.name || "Unknown Artist"}
                    </p>

                    <p className="mt-2 text-sm text-gray-400">
                      {release.type} • {release.releaseDate}
                    </p>

                    <p className="mt-3 text-sm">
                      {release.published
                        ? "🟢 Published"
                        : "⚪ Unpublished"}
                    </p>

                    {featured && (
                      <p className="mt-2 font-bold text-yellow-400">
                        ⭐ FEATURED RELEASE
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={() => handleEdit(release)}
                      className="mt-5 rounded-lg bg-red-600 px-5 py-3 font-bold hover:bg-red-700"
                    >
                      ✏️ EDIT RELEASE
                    </button>
                  </article>
                );
              })}

            </div>
          )}
        </section>

      </div>
    </main>
  );
}