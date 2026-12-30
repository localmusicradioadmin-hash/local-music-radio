"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";

import Link from "next/link";

import {
  onAuthStateChanged,
  updateProfile,
  type User,
} from "firebase/auth";

import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";

import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytes,
} from "firebase/storage";

import { auth, db, storage } from "../../lib/firebase";

type ListenerProfile = {
  displayName: string;
  photoPath: string;
};

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function photoBelongsToUser(path: string, uid: string) {
  return [
    `listener-photos/${uid}/profile.jpg`,
    `listener-photos/${uid}/profile.png`,
    `listener-photos/${uid}/profile.webp`,
  ].includes(path);
}

export default function ProfilePage() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<string | null>(null);
  const userRef = useRef<User | null>(null);

  const [user, setUser] = useState<User | null>(null);

  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);

  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);

  const [profileExists, setProfileExists] = useState(false);

  const [displayName, setDisplayName] = useState("");
  const [photoPath, setPhotoPath] = useState("");

  const [photoURL, setPhotoURL] = useState("");
  const [previewURL, setPreviewURL] = useState("");

  const [selectedFile, setSelectedFile] =
    useState<File | null>(null);

  const [message, setMessage] = useState("");

  const busy = saving || uploading || removing;

  function clearPreview() {
    if (previewRef.current) {
      URL.revokeObjectURL(previewRef.current);
      previewRef.current = null;
    }

    setPreviewURL("");
    setSelectedFile(null);
  }

  useEffect(() => {
    let active = true;
    let requestNumber = 0;

    const unsubscribe = onAuthStateChanged(
      auth,
      async (currentUser) => {
        const requestId = ++requestNumber;

        if (!active) return;

        userRef.current = currentUser;

        setUser(currentUser);
        setChecking(false);
        setMessage("");

        if (!currentUser) {
          setDisplayName("");
          setPhotoPath("");
          setPhotoURL("");
          setProfileExists(false);
          setLoading(false);
          return;
        }

        setLoading(true);

        try {
          const profileRef = doc(
            db,
            "listenerProfiles",
            currentUser.uid
          );

          const snapshot = await getDoc(profileRef);

          if (
            !active ||
            requestId !== requestNumber
          ) {
            return;
          }

          if (snapshot.exists()) {
            const data = snapshot.data() as ListenerProfile;

            setDisplayName(
              data.displayName ||
                currentUser.displayName ||
                ""
            );

            const savedPath =
              typeof data.photoPath === "string"
                ? data.photoPath
                : "";

            const safePath = photoBelongsToUser(
              savedPath,
              currentUser.uid
            )
              ? savedPath
              : "";

            setPhotoPath(safePath);
            setProfileExists(true);

            if (safePath) {
              try {
                const url = await getDownloadURL(
                  ref(storage, safePath)
                );

                if (
                  active &&
                  requestId === requestNumber
                ) {
                  setPhotoURL(url);
                }
              } catch (error) {
                console.error(
                  "Profile picture loading failed:",
                  error
                );

                if (
                  active &&
                  requestId === requestNumber
                ) {
                  setPhotoURL("");
                }
              }
            } else {
              setPhotoURL("");
            }
          } else {
            setDisplayName(
              currentUser.displayName || ""
            );

            setPhotoPath("");
            setPhotoURL("");
            setProfileExists(false);
          }
        } catch (error) {
          console.error(
            "Profile loading failed:",
            error
          );

          if (active) {
            setMessage(
              "Unable to load your profile."
            );
          }
        } finally {
          if (
            active &&
            requestId === requestNumber
          ) {
            setLoading(false);
          }
        }
      }
    );

    return () => {
      active = false;
      unsubscribe();

      if (previewRef.current) {
        URL.revokeObjectURL(previewRef.current);
        previewRef.current = null;
      }
    };
  }, []);

  async function saveProfileData(
    currentUser: User,
    name: string,
    newPhotoPath: string
  ) {
    const profileRef = doc(
      db,
      "listenerProfiles",
      currentUser.uid
    );

    const snapshot = await getDoc(profileRef);

    if (snapshot.exists()) {
      await updateDoc(profileRef, {
        displayName: name,
        photoPath: newPhotoPath,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(profileRef, {
        displayName: name,
        photoPath: newPhotoPath,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    setProfileExists(true);
  }

  async function handleSave(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    const currentUser = userRef.current;

    if (!currentUser || busy) return;

    const name = displayName.trim();

    if (name.length < 2 || name.length > 50) {
      setMessage(
        "Display name must be between 2 and 50 characters."
      );
      return;
    }

    setSaving(true);
    setMessage("");

    try {
      await saveProfileData(
        currentUser,
        name,
        photoPath
      );

      await updateProfile(currentUser, {
        displayName: name,
      });

      setMessage("Profile saved successfully!");
    } catch (error) {
      console.error(
        "Profile saving failed:",
        error
      );

      setMessage(
        "Unable to save your profile. Check Firebase permissions."
      );
    } finally {
      setSaving(false);
    }
  }

  function handleFileChange(
    event: ChangeEvent<HTMLInputElement>
  ) {
    const file = event.target.files?.[0];

    if (!file) return;

    setMessage("");

    const extension = ALLOWED_TYPES[file.type];

    if (!extension) {
      setMessage(
        "Please select a JPG, PNG, or WebP image."
      );

      event.target.value = "";
      return;
    }

    if (
      file.size <= 0 ||
      file.size >= MAX_FILE_SIZE
    ) {
      setMessage(
        "Your picture must be smaller than 5 MB."
      );

      event.target.value = "";
      return;
    }

    clearPreview();

    const preview = URL.createObjectURL(file);

    previewRef.current = preview;

    setSelectedFile(file);
    setPreviewURL(preview);

    event.target.value = "";
  }

  async function handleUpload() {
    const currentUser = userRef.current;

    if (!currentUser || !selectedFile || busy) {
      return;
    }

    const name = displayName.trim();

    if (name.length < 2 || name.length > 50) {
      setMessage(
        "Enter a display name between 2 and 50 characters first."
      );
      return;
    }

    const extension = ALLOWED_TYPES[selectedFile.type];

    if (
      !extension ||
      selectedFile.size <= 0 ||
      selectedFile.size >= MAX_FILE_SIZE
    ) {
      setMessage(
        "Please select a valid image smaller than 5 MB."
      );
      return;
    }

    setUploading(true);
    setMessage("");

    const newPath =
      `listener-photos/${currentUser.uid}/profile.${extension}`;

    const oldPath = photoPath;

    try {
      const storageRef = ref(storage, newPath);

      await uploadBytes(
        storageRef,
        selectedFile,
        {
          contentType: selectedFile.type,
        }
      );

      const url = await getDownloadURL(storageRef);

      await saveProfileData(
        currentUser,
        name,
        newPath
      );

      setPhotoPath(newPath);
      setPhotoURL(url);

      clearPreview();

      setMessage(
        "Profile picture uploaded successfully!"
      );

      // Remove the old file only after the
      // new photo is saved to Firestore.
      if (
        oldPath &&
        oldPath !== newPath &&
        photoBelongsToUser(
          oldPath,
          currentUser.uid
        )
      ) {
        try {
          await deleteObject(ref(storage, oldPath));
        } catch (error) {
          console.warn(
            "Old profile photo cleanup failed:",
            error
          );
        }
      }
    } catch (error) {
      console.error(
        "Profile picture upload failed:",
        error
      );

      setMessage(
        "Unable to upload your picture. Check Storage permissions and try again."
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleRemovePhoto() {
    const currentUser = userRef.current;

    if (!currentUser || busy) return;

    if (!photoPath) {
      clearPreview();
      setPhotoURL("");
      setMessage("No profile picture to remove.");
      return;
    }

    setRemoving(true);
    setMessage("");

    const oldPath = photoPath;

    try {
      const name =
        displayName.trim().length >= 2
          ? displayName.trim()
          : currentUser.displayName ||
            "Music Listener";

      // Remove the photo reference first.
      await saveProfileData(
        currentUser,
        name,
        ""
      );

      setPhotoPath("");
      setPhotoURL("");

      clearPreview();

      if (
        photoBelongsToUser(
          oldPath,
          currentUser.uid
        )
      ) {
        try {
          await deleteObject(
            ref(storage, oldPath)
          );
        } catch (error) {
          console.warn(
            "Photo deletion failed:",
            error
          );

          setMessage(
            "Picture removed from your profile, but Storage cleanup needs attention."
          );

          return;
        }
      }

      setMessage(
        "Profile picture removed successfully!"
      );
    } catch (error) {
      console.error(
        "Profile picture removal failed:",
        error
      );

      setMessage(
        "Unable to remove your picture."
      );
    } finally {
      setRemoving(false);
    }
  }

  if (checking) {
    return (
      <main className="min-h-screen bg-black p-8 text-white">
        Checking your account...
      </main>
    );
  }

  if (!user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-black p-6 text-white">
        <div className="w-full max-w-md rounded-2xl bg-gray-900 p-8 text-center">

          <h1 className="text-3xl font-bold text-red-500">
            LISTENER PROFILE
          </h1>

          <p className="mt-4 text-gray-400">
            Sign in to manage your profile.
          </p>

          <Link
            href="/login"
            className="mt-6 inline-block rounded-lg bg-red-600 px-6 py-3 font-bold"
          >
            SIGN IN
          </Link>

          <p className="mt-6 text-sm text-gray-400">
            New listener?{" "}
            <Link
              href="/register"
              className="text-red-500 hover:underline"
            >
              Create Account
            </Link>
          </p>

        </div>
      </main>
    );
  }

  const displayedPhoto = previewURL || photoURL;

  return (
    <main className="min-h-screen bg-black p-6 text-white md:p-10">

      <div className="mx-auto max-w-2xl">

        <Link
          href="/"
          className="text-red-500 hover:underline"
        >
          ← Back to LOCAL MUSIC RADIO
        </Link>

        <header className="mt-8 text-center">

          <h1 className="text-3xl font-bold text-red-500">
            MY LISTENER PROFILE
          </h1>

          <p className="mt-3 text-gray-400">
            Your music. Your identity. Your community.
          </p>

        </header>

        <div className="mt-8 rounded-2xl border border-gray-800 bg-gray-950 p-8">

          {/* PROFILE PICTURE */}

          <div className="mb-6 flex justify-center">

            <div className="flex h-36 w-36 items-center justify-center overflow-hidden rounded-full border-4 border-red-600 bg-gray-800">

              {displayedPhoto ? (
                <img
                  src={displayedPhoto}
                  alt="Your profile picture"
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="text-6xl">
                  👤
                </span>
              )}

            </div>

          </div>

          {/* PHOTO CONTROLS */}

          <div className="mb-8 space-y-4 text-center">

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              disabled={busy || loading}
              className="hidden"
              aria-label="Choose profile picture"
            />

            <button
              type="button"
              disabled={busy || loading}
              onClick={() =>
                fileInputRef.current?.click()
              }
              className="rounded-lg bg-gray-700 px-5 py-3 font-bold hover:bg-gray-600 disabled:opacity-50"
            >
              📸 CHOOSE PICTURE
            </button>

            {selectedFile && (
              <div className="space-y-3">

                <p className="break-all text-sm text-gray-400">
                  Selected: {selectedFile.name}
                </p>

                <button
                  type="button"
                  onClick={() => void handleUpload()}
                  disabled={busy}
                  className="w-full rounded-lg bg-red-600 px-5 py-3 font-bold hover:bg-red-700 disabled:opacity-50"
                >
                  {uploading
                    ? "UPLOADING..."
                    : "UPLOAD PICTURE"}
                </button>

                <button
                  type="button"
                  onClick={clearPreview}
                  disabled={busy}
                  className="text-sm text-gray-400 hover:text-white"
                >
                  Cancel Selection
                </button>

              </div>
            )}

            {photoPath && (
              <button
                type="button"
                onClick={() => void handleRemovePhoto()}
                disabled={busy}
                className="block w-full rounded-lg border border-red-700 px-5 py-3 font-bold text-red-400 hover:bg-red-950 disabled:opacity-50"
              >
                {removing
                  ? "REMOVING..."
                  : "REMOVE PROFILE PICTURE"}
              </button>
            )}

            <p className="text-xs text-gray-500">
              JPG, PNG, or WebP. Maximum 5 MB.
            </p>

            <p className="text-xs text-gray-500">
              Profile pictures are publicly visible.
            </p>

          </div>

          {/* PROFILE DETAILS */}

          {loading ? (
            <p className="text-center text-gray-400">
              Loading your profile...
            </p>
          ) : (
            <form
              onSubmit={handleSave}
              className="space-y-6"
            >

              <div>
                <label
                  htmlFor="displayName"
                  className="mb-2 block font-semibold"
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
                  minLength={2}
                  maxLength={50}
                  required
                  disabled={busy}
                  className="w-full rounded-lg border border-gray-700 bg-black p-3"
                />
              </div>

              <div>
                <label className="mb-2 block font-semibold">
                  Email Address
                </label>

                <p className="rounded-lg border border-gray-800 bg-gray-900 p-3 text-gray-400">
                  {user.email || "No email available"}
                </p>

                <p className="mt-2 text-xs text-gray-500">
                  Your email is private and cannot be edited here.
                </p>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-red-600 px-6 py-3 font-bold hover:bg-red-700 disabled:opacity-50"
              >
                {saving
                  ? "SAVING..."
                  : "SAVE PROFILE"}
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

          {profileExists && (
            <p className="mt-4 text-center text-xs text-green-400">
              Firestore profile connected
            </p>
          )}

          {/* FUTURE LISTENER FEATURES */}

          <div className="mt-8 border-t border-gray-800 pt-6">

            <h2 className="text-xl font-bold">
              MY MUSIC
            </h2>

            <p className="mt-3 text-gray-400">
              Your favorite songs and playlists will appear here.
            </p>

          </div>

        </div>

      </div>

    </main>
  );
}