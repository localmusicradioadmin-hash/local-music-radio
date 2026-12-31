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

import ListenerPhotoGallery from "../../components/ListenerPhotoGallery";

type ListenerProfile = {
  displayName: string;
  photoPath: string;
};

type PrivacySettings = {
  shareLikedSongs: boolean;
  showOnline: boolean;
  allowMessages: boolean;
  shareListeningActivity: boolean;
  sharePhotoGallery: boolean;
};

const DEFAULT_PRIVACY: PrivacySettings = {
  shareLikedSongs: false,
  showOnline: false,
  allowMessages: false,
  shareListeningActivity: false,
  sharePhotoGallery: false,
};

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function photoBelongsToUser(
  path: string,
  uid: string
) {
  return [
    `listener-photos/${uid}/profile.jpg`,
    `listener-photos/${uid}/profile.png`,
    `listener-photos/${uid}/profile.webp`,
  ].includes(path);
}

function validName(name: string) {
  return name.length >= 2 && name.length <= 50;
}

export default function ProfileContent() {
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

  const [privacy, setPrivacy] =
    useState<PrivacySettings>({
      ...DEFAULT_PRIVACY,
    });

  const [savedPrivacy, setSavedPrivacy] =
    useState<PrivacySettings>({
      ...DEFAULT_PRIVACY,
    });

  const [privacyLoading, setPrivacyLoading] =
    useState(true);

  const [privacySaving, setPrivacySaving] =
    useState(false);

  const [privacyLoadFailed, setPrivacyLoadFailed] =
    useState(false);

  const [privacyMessage, setPrivacyMessage] =
    useState("");

  const busy =
    saving ||
    uploading ||
    removing ||
    privacySaving;

  const privacyChanged =
    JSON.stringify(privacy) !==
    JSON.stringify(savedPrivacy);

  function clearPreview() {
    if (previewRef.current) {
      URL.revokeObjectURL(previewRef.current);
      previewRef.current = null;
    }

    setPreviewURL("");
    setSelectedFile(null);
  }

  // LOAD ACCOUNT, PROFILE, AND PRIVACY SETTINGS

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
        setPrivacyMessage("");
        setPrivacyLoadFailed(false);

        setPrivacy({ ...DEFAULT_PRIVACY });
        setSavedPrivacy({ ...DEFAULT_PRIVACY });

        if (!currentUser) {
          setDisplayName("");
          setPhotoPath("");
          setPhotoURL("");
          setProfileExists(false);
          setLoading(false);
          setPrivacyLoading(false);
          return;
        }

        setLoading(true);
        setPrivacyLoading(true);

        // LOAD PROFILE INFORMATION

        try {
          const snapshot = await getDoc(
            doc(
              db,
              "listenerProfiles",
              currentUser.uid
            )
          );

          if (!active || requestId !== requestNumber) {
            return;
          }

          if (snapshot.exists()) {
            const data =
              snapshot.data() as ListenerProfile;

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
                  "Profile photo loading failed:",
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

          if (
            active &&
            requestId === requestNumber
          ) {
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

        // LOAD PRIVACY SETTINGS

        try {
          const snapshot = await getDoc(
            doc(
              db,
              "listenerPrivacy",
              currentUser.uid
            )
          );

          if (!active || requestId !== requestNumber) {
            return;
          }

          const data = snapshot.exists()
            ? snapshot.data()
            : {};

          const settings: PrivacySettings = {
            shareLikedSongs:
              data.shareLikedSongs === true,

            showOnline:
              data.showOnline === true,

            allowMessages:
              data.allowMessages === true,

            shareListeningActivity:
              data.shareListeningActivity === true,

            sharePhotoGallery:
              data.sharePhotoGallery === true,
          };

          setPrivacy(settings);
          setSavedPrivacy({ ...settings });
        } catch (error) {
          console.error(
            "Privacy loading failed:",
            error
          );

          if (
            active &&
            requestId === requestNumber
          ) {
            setPrivacyLoadFailed(true);
            setPrivacyMessage(
              "Unable to load privacy settings. Refresh before making changes."
            );
          }
        } finally {
          if (
            active &&
            requestId === requestNumber
          ) {
            setPrivacyLoading(false);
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

  // SAVE PROFILE INFORMATION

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

  // SAVE DISPLAY NAME

  async function handleSave(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    const currentUser = userRef.current;

    if (!currentUser || busy) return;

    const name = displayName.trim();

    if (!validName(name)) {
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
        "Unable to save your profile."
      );
    } finally {
      setSaving(false);
    }
  }

  // SELECT PROFILE PICTURE

  function handleFileChange(
    event: ChangeEvent<HTMLInputElement>
  ) {
    const file = event.target.files?.[0];

    if (!file) return;

    setMessage("");

    if (!ALLOWED_TYPES[file.type]) {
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

  // UPLOAD PROFILE PICTURE WITHOUT REQUIRING A NAME

  async function handleUpload() {
    const currentUser = userRef.current;

    if (!currentUser || !selectedFile || busy) {
      return;
    }

    const extension =
      ALLOWED_TYPES[selectedFile.type];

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

    const enteredName = displayName.trim();

    const existingName =
      currentUser.displayName?.trim() || "";

    const name = validName(enteredName)
      ? enteredName
      : validName(existingName)
        ? existingName
        : "Music Listener";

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
      setDisplayName(name);

      clearPreview();

      setMessage(
        "Profile picture uploaded successfully!"
      );

      if (
        oldPath &&
        oldPath !== newPath &&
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
        "Unable to upload your picture. Please try again."
      );
    } finally {
      setUploading(false);
    }
  }

  // REMOVE PROFILE PICTURE

  async function handleRemovePhoto() {
    const currentUser = userRef.current;

    if (!currentUser || busy) return;

    if (!photoPath) {
      clearPreview();
      setPhotoURL("");
      setMessage(
        "No profile picture to remove."
      );
      return;
    }

    setRemoving(true);
    setMessage("");

    const oldPath = photoPath;

    try {
      const enteredName = displayName.trim();

      const name = validName(enteredName)
        ? enteredName
        : "Music Listener";

      await saveProfileData(
        currentUser,
        name,
        ""
      );

      setPhotoPath("");
      setPhotoURL("");
      setDisplayName(name);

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

  // CHANGE PRIVACY SWITCH

  function updatePrivacy(
    key: keyof PrivacySettings
  ) {
    if (
      privacyLoading ||
      privacySaving ||
      privacyLoadFailed
    ) {
      return;
    }

    setPrivacy((previous) => ({
      ...previous,
      [key]: !previous[key],
    }));

    setPrivacyMessage("");
  }

  // SAVE PRIVACY SETTINGS

  async function handleSavePrivacy() {
    const currentUser = userRef.current;

    if (
      !currentUser ||
      privacyLoading ||
      privacyLoadFailed ||
      busy
    ) {
      return;
    }

    setPrivacySaving(true);
    setPrivacyMessage("");

    const privacyRef = doc(
      db,
      "listenerPrivacy",
      currentUser.uid
    );

    try {
      const snapshot = await getDoc(privacyRef);

      if (snapshot.exists()) {
        await updateDoc(privacyRef, {
          ...privacy,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(privacyRef, {
          ...privacy,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      setSavedPrivacy({ ...privacy });

      setPrivacyMessage(
        "Privacy settings saved successfully!"
      );
    } catch (error) {
      console.error(
        "Privacy settings save failed:",
        error
      );

      setPrivacyMessage(
        "Unable to save privacy settings. Please try again."
      );
    } finally {
      setPrivacySaving(false);
    }
  }

  // PRIVACY SWITCH COMPONENT

  function PrivacySwitch({
    label,
    description,
    setting,
  }: {
    label: string;
    description: string;
    setting: keyof PrivacySettings;
  }) {
    const enabled = privacy[setting];

    return (
      <div className="flex items-center justify-between gap-4 border-b border-gray-800 py-5 last:border-b-0">

        <div className="min-w-0 flex-1">
          <p className="font-semibold text-white">
            {label}
          </p>

          <p className="mt-2 text-sm leading-6 text-gray-400">
            {description}
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-label={label}
          aria-checked={enabled}
          disabled={
            privacyLoading ||
            privacySaving ||
            privacyLoadFailed
          }
          onClick={() => updatePrivacy(setting)}
          className={`relative h-8 w-16 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
            enabled
              ? "bg-green-600"
              : "bg-gray-600"
          }`}
        >
          <span
            className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow-md transition-all ${
              enabled ? "left-9" : "left-1"
            }`}
          />
        </button>

      </div>
    );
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
      <main className="flex min-h-screen items-center justify-center bg-black p-6 text-white">

        <div className="w-full max-w-md rounded-2xl bg-gray-900 p-8 text-center">

          <h1 className="text-3xl font-bold text-red-500">
            PROFILE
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
            MY PROFILE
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

          {/* PROFILE PHOTO CONTROLS */}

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
              You can upload a picture before setting a display name.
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

          {/* PROFILE STATUS */}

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

          {/* PHOTO GALLERY */}

          <ListenerPhotoGallery />

          {/* PRIVACY SETTINGS */}

          <div className="mt-10 border-t border-gray-800 pt-8">

            <h2 className="text-2xl font-bold text-red-500">
              🔐 PRIVACY SETTINGS
            </h2>

            <p className="mt-3 text-sm leading-6 text-gray-400">
              Choose what other LOCAL MUSIC RADIO
              members can see and how they can
              interact with you.
            </p>

            <div className="mt-6 rounded-xl border border-gray-800 bg-gray-900 p-5">

              {privacyLoading ? (
                <p className="py-6 text-center text-gray-400">
                  Loading privacy settings...
                </p>
              ) : (
                <>
                  <PrivacySwitch
                    label="❤️ Share My Liked Songs"
                    description="Allow other members to see your shared favorite songs."
                    setting="shareLikedSongs"
                  />

                  <PrivacySwitch
                    label="🟢 Show Me in Current Listeners"
                    description="Show your profile in the online member directory."
                    setting="showOnline"
                  />

                  <PrivacySwitch
                    label="💬 Allow Private Messages"
                    description="Allow other members to start private conversations."
                    setting="allowMessages"
                  />

                  <PrivacySwitch
                    label="🎵 Share My Listening Activity"
                    description="Allow sharing your listening activity when supported."
                    setting="shareListeningActivity"
                  />

                  <PrivacySwitch
                    label="📸 Share My Photo Gallery"
                    description="Allow other members to view your gallery when sharing is available."
                    setting="sharePhotoGallery"
                  />
                </>
              )}

            </div>

            <button
              type="button"
              onClick={() => void handleSavePrivacy()}
              disabled={
                busy ||
                privacyLoading ||
                privacyLoadFailed ||
                !privacyChanged
              }
              className="mt-6 w-full rounded-xl bg-red-600 px-6 py-4 font-bold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {privacySaving
                ? "SAVING PRIVACY SETTINGS..."
                : "SAVE PRIVACY SETTINGS"}
            </button>

            {privacyChanged && !privacySaving && (
              <p className="mt-3 text-center text-sm text-yellow-400">
                You have unsaved privacy changes.
              </p>
            )}

            {privacyMessage && (
              <p
                role="status"
                className="mt-4 text-center text-sm text-gray-300"
              >
                {privacyMessage}
              </p>
            )}

            <p className="mt-5 text-center text-xs leading-5 text-gray-500">
              All sharing is OFF by default.
              Your choices are saved privately.
            </p>

          </div>

          {/* MY MUSIC */}

          <div className="mt-8 border-t border-gray-800 pt-6">

            <h2 className="text-xl font-bold">
              MY MUSIC
            </h2>

            <p className="mt-3 text-gray-400">
              Your favorite songs and playlists will appear here.
            </p>

            <Link
              href="/my-music"
              className="mt-5 inline-block rounded-lg bg-red-600 px-5 py-3 font-bold hover:bg-red-700"
            >
              OPEN MY MUSIC
            </Link>

          </div>

        </div>

      </div>

    </main>
  );
}