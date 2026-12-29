"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { onAuthStateChanged, type User } from "firebase/auth";
import {
  addDoc,
  collection,
  doc,
  getDocs,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";

import { auth, db } from "../../../lib/firebase";
import ArtistPhotoUpload from "../../../components/ArtistPhotoUpload";

type Artist = {
  id: string;
  name: string;
  city: string;
  biography: string;
  image: string;
  published: boolean;
};

export default function ManageArtistsPage() {
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [checking, setChecking] = useState(true);

  const [artists, setArtists] = useState<Artist[]>([]);
  const [loadingArtists, setLoadingArtists] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [city, setCity] = useState("Monroe, Louisiana");
  const [biography, setBiography] = useState("");
  const [image, setImage] = useState("");
  const [published, setPublished] = useState(false);

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  // CHECK ADMIN PERMISSIONS
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      async (currentUser) => {
        setChecking(true);
        setIsAdmin(false);
        setUser(currentUser);

        if (!currentUser) {
          setChecking(false);
          return;
        }

        try {
          const token = await currentUser.getIdTokenResult(true);
          setIsAdmin(token.claims.admin === true);
        } catch (error) {
          console.error(error);
          setMessage("Unable to verify administrator access.");
        } finally {
          setChecking(false);
        }
      }
    );

    return () => unsubscribe();
  }, []);

  // LOAD ARTISTS FROM FIREBASE
  useEffect(() => {
    if (!isAdmin) {
      setArtists([]);
      return;
    }

    let active = true;

    async function load() {
      setLoadingArtists(true);

      try {
        const snapshot = await getDocs(collection(db, "artists"));

        const list: Artist[] = snapshot.docs.map((item) => {
          const data = item.data();

          return {
            id: item.id,
            name: data.name || "",
            city: data.city || "",
            biography: data.biography || "",
            image: data.image || "",
            published: data.published === true,
          };
        });

        list.sort((a, b) => a.name.localeCompare(b.name));

        if (active) setArtists(list);
      } catch (error) {
        console.error(error);
        if (active) setMessage("Unable to load artists.");
      } finally {
        if (active) setLoadingArtists(false);
      }
    }

    load();

    return () => {
      active = false;
    };
  }, [isAdmin]);

  // RESET FORM
  function resetForm() {
    setEditingId(null);
    setName("");
    setCity("Monroe, Louisiana");
    setBiography("");
    setImage("");
    setPublished(false);
  }

  // EDIT EXISTING ARTIST
  function handleEditArtist(artist: Artist) {
    setEditingId(artist.id);
    setName(artist.name);
    setCity(artist.city);
    setBiography(artist.biography);
    setImage(artist.image);
    setPublished(artist.published);
    setMessage("");

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // SAVE NEW OR EXISTING ARTIST
  async function handleSaveArtist(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!isAdmin || !user) {
      setMessage("Administrator access required.");
      return;
    }

    if (!name.trim()) {
      setMessage("Please enter an artist name.");
      return;
    }

    setSaving(true);
    setMessage("");

    try {
      const artistData = {
        name: name.trim(),
        city: city.trim(),
        biography: biography.trim(),
        image: image.trim(),
        published,
      };

      if (editingId) {
        await updateDoc(doc(db, "artists", editingId), {
          ...artistData,
          updatedAt: serverTimestamp(),
          updatedBy: user.uid,
        });

        setMessage("Artist updated successfully!");
      } else {
        await addDoc(collection(db, "artists"), {
          ...artistData,
          createdAt: serverTimestamp(),
          createdBy: user.uid,
        });

        setMessage("Artist added successfully!");
      }

      resetForm();

      const snapshot = await getDocs(collection(db, "artists"));

      const list: Artist[] = snapshot.docs.map((item) => {
        const data = item.data();

        return {
          id: item.id,
          name: data.name || "",
          city: data.city || "",
          biography: data.biography || "",
          image: data.image || "",
          published: data.published === true,
        };
      });

      list.sort((a, b) => a.name.localeCompare(b.name));
      setArtists(list);
    } catch (error) {
      console.error(error);
      setMessage("Unable to save artist. Check Firebase permissions.");
    } finally {
      setSaving(false);
    }
  }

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

        <Link href="/admin" className="mt-5 inline-block text-red-400">
          Return to Login
        </Link>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-black p-6 text-white md:p-10">
      <div className="mx-auto max-w-5xl">

        <header className="mb-10">
          <Link href="/admin" className="text-red-500">
            ← Back to Control Center
          </Link>

          <h1 className="mt-6 text-4xl font-bold">
            MANAGE ARTISTS
          </h1>

          <p className="mt-3 text-gray-400">
            LOCAL MUSIC RADIO ADMINISTRATOR
          </p>
        </header>

        <section className="rounded-2xl bg-gray-900 p-6">
          <h2 className="mb-6 text-2xl font-bold text-red-500">
            {editingId ? "✏️ EDIT ARTIST" : "🎤 ADD NEW ARTIST"}
          </h2>

          <form onSubmit={handleSaveArtist} className="space-y-5">

            <div>
              <label htmlFor="artist-name" className="mb-2 block">
                Artist Name
              </label>

              <input
                id="artist-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={120}
                className="w-full rounded-lg border border-gray-700 bg-black p-3"
              />
            </div>

            <div>
              <label htmlFor="artist-city" className="mb-2 block">
                Hometown
              </label>

              <input
                id="artist-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                maxLength={120}
                className="w-full rounded-lg border border-gray-700 bg-black p-3"
              />
            </div>

            <div>
              <label htmlFor="artist-bio" className="mb-2 block">
                Biography
              </label>

              <textarea
                id="artist-bio"
                value={biography}
                onChange={(e) => setBiography(e.target.value)}
                rows={5}
                maxLength={5000}
                className="w-full rounded-lg border border-gray-700 bg-black p-3"
              />
            </div>

            <div>
              <label htmlFor="artist-image" className="mb-2 block">
                Artwork URL
              </label>

              <input
                id="artist-image"
                value={image}
                onChange={(e) => setImage(e.target.value)}
                placeholder="/artwork/cover-1.jpg"
                className="w-full rounded-lg border border-gray-700 bg-black p-3"
              />
            </div>
            {editingId && (
  <ArtistPhotoUpload
    key={editingId}
    artistId={editingId}
    onUploaded={(url) => {
      setImage(url);
    }}
  />
)}

            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={published}
                onChange={(e) => setPublished(e.target.checked)}
              />
              Publish Artist
            </label>

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-red-600 px-6 py-3 font-bold disabled:opacity-50"
              >
                {saving
                  ? "SAVING..."
                  : editingId
                    ? "💾 SAVE CHANGES"
                    : "➕ ADD ARTIST"}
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
            <p role="status" className="mt-5 text-sm text-gray-300">
              {message}
            </p>
          )}
        </section>

        <section className="mt-10">
          <h2 className="mb-6 text-2xl font-bold">
            EXISTING ARTISTS
          </h2>

          {loadingArtists ? (
            <p>Loading artists...</p>
          ) : artists.length === 0 ? (
            <p className="text-gray-400">No artists added yet.</p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {artists.map((artist) => (
                <article
                  key={artist.id}
                  className="rounded-xl bg-gray-900 p-5"
                >
                  <h3 className="text-xl font-bold">
                    {artist.name}
                  </h3>

                  <p className="mt-2 text-gray-400">
                    {artist.city}
                  </p>

                  <p className="mt-3 text-sm text-gray-400">
                    {artist.published
                      ? "🟢 Published"
                      : "⚪ Unpublished"}
                  </p>

                  <button
                    type="button"
                    onClick={() => handleEditArtist(artist)}
                    className="mt-5 rounded-lg bg-red-600 px-5 py-3 font-bold"
                  >
                    ✏️ EDIT ARTIST
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}