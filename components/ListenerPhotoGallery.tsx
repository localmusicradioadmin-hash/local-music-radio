"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";

import {
  onAuthStateChanged,
  type User,
} from "firebase/auth";

import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  type Timestamp,
} from "firebase/firestore";

import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytes,
} from "firebase/storage";

import { auth, db, storage } from "../lib/firebase";

type GalleryPhoto = {
  id: string;
  storagePath: string;
  contentType: string;
  createdAt?: Timestamp;
};

type DisplayPhoto = GalleryPhoto & {
  url: string;
};

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const MAX_PHOTOS_PER_UPLOAD = 10;

const MAX_GALLERY_PHOTOS = 100;

const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export default function ListenerPhotoGallery() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [user, setUser] = useState<User | null>(null);

  const [checking, setChecking] = useState(true);

  const [photos, setPhotos] = useState<GalleryPhoto[]>([]);

  const [displayPhotos, setDisplayPhotos] =
    useState<DisplayPhoto[]>([]);

  const [loading, setLoading] = useState(true);

  const [uploading, setUploading] = useState(false);

  const [deletingId, setDeletingId] = useState("");

  const [selectedFiles, setSelectedFiles] =
    useState<File[]>([]);

  const [selectedPhoto, setSelectedPhoto] =
    useState<DisplayPhoto | null>(null);

  const [message, setMessage] = useState("");

  const busy = uploading || Boolean(deletingId);

  // CHECK ACCOUNT

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (currentUser) => {
        setUser(currentUser);
        setChecking(false);
      }
    );

    return () => unsubscribe();
  }, []);

  // LOAD GALLERY RECORDS

  useEffect(() => {
    if (!user) {
      setPhotos([]);
      setDisplayPhotos([]);
      setLoading(false);
      return;
    }

    setLoading(true);

    const galleryQuery = query(
      collection(
        db,
        "listenerGalleries",
        user.uid,
        "photos"
      ),
      orderBy("createdAt", "desc")
    );

    const unsubscribe = onSnapshot(
      galleryQuery,
      (snapshot) => {
        const list: GalleryPhoto[] =
          snapshot.docs.map((item) => {
            const data = item.data();

            return {
              id: item.id,
              storagePath: String(
                data.storagePath || ""
              ),
              contentType: String(
                data.contentType || ""
              ),
              createdAt: data.createdAt,
            };
          });

        setPhotos(list);
        setLoading(false);
      },
      (error) => {
        console.error(
          "Gallery loading failed:",
          error
        );

        setMessage(
          "Unable to load your photo gallery."
        );

        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user]);

  // LOAD GALLERY IMAGES

  useEffect(() => {
    if (!user || photos.length === 0) {
      setDisplayPhotos([]);
      return;
    }

    let active = true;

    async function loadImages() {
      const results = await Promise.all(
        photos.map(async (photo) => {
          const expectedPrefix =
            `listener-galleries/${user!.uid}/${photo.id}.`;

          if (
            !photo.storagePath.startsWith(
              expectedPrefix
            )
          ) {
            return null;
          }

          try {
            const url = await getDownloadURL(
              ref(storage, photo.storagePath)
            );

            return {
              ...photo,
              url,
            };
          } catch (error) {
            console.error(
              "Unable to load gallery picture:",
              error
            );

            return null;
          }
        })
      );

      if (!active) return;

      setDisplayPhotos(
        results.filter(
          (photo): photo is DisplayPhoto =>
            photo !== null
        )
      );
    }

    void loadImages();

    return () => {
      active = false;
    };
  }, [user, photos]);

  // SELECT MULTIPLE PICTURES

  function handleFileChange(
    event: ChangeEvent<HTMLInputElement>
  ) {
    const files = Array.from(
      event.target.files || []
    );

    event.target.value = "";

    if (files.length === 0) return;

    setMessage("");

    if (files.length > MAX_PHOTOS_PER_UPLOAD) {
      setMessage(
        "Please select no more than 10 pictures at once."
      );

      return;
    }

    for (const file of files) {
      if (!ALLOWED_TYPES[file.type]) {
        setMessage(
          "Only JPG, PNG, and WebP pictures are allowed."
        );

        return;
      }

      if (
        file.size <= 0 ||
        file.size >= MAX_FILE_SIZE
      ) {
        setMessage(
          "Each picture must be smaller than 5 MB."
        );

        return;
      }
    }

    if (
      photos.length + files.length >
      MAX_GALLERY_PHOTOS
    ) {
      setMessage(
        "Your gallery can contain up to 100 pictures."
      );

      return;
    }

    setSelectedFiles(files);
  }

  // UPLOAD PICTURES

  async function handleUpload() {
    if (
      !user ||
      selectedFiles.length === 0 ||
      busy
    ) {
      return;
    }

    setUploading(true);
    setMessage("");

    let uploadedCount = 0;

    try {
      for (const file of selectedFiles) {
        const extension =
          ALLOWED_TYPES[file.type];

        if (!extension) continue;

        // Generate a unique Firestore document ID.

        const photoRef = doc(
          collection(
            db,
            "listenerGalleries",
            user.uid,
            "photos"
          )
        );

        const photoId = photoRef.id;

        const storagePath =
          `listener-galleries/${user.uid}/${photoId}.${extension}`;

        const storageRef = ref(
          storage,
          storagePath
        );

        // Upload the picture.

        await uploadBytes(
          storageRef,
          file,
          {
            contentType: file.type,
          }
        );

        // Save its gallery record.

        try {
          await setDoc(photoRef, {
            photoId,
            storagePath,
            contentType: file.type,
            createdAt: serverTimestamp(),
          });

          uploadedCount += 1;
        } catch (error) {
          // Clean up the uploaded file if
          // its Firestore record cannot be saved.

          try {
            await deleteObject(storageRef);
          } catch (cleanupError) {
            console.warn(
              "Gallery upload cleanup failed:",
              cleanupError
            );
          }

          throw error;
        }
      }

      setSelectedFiles([]);

      setMessage(
        `${uploadedCount} picture(s) uploaded successfully!`
      );
    } catch (error) {
      console.error(
        "Gallery upload failed:",
        error
      );

      setMessage(
        `Uploaded ${uploadedCount} picture(s). Another upload failed. Please check Firebase permissions.`
      );
    } finally {
      setUploading(false);
    }
  }

  // DELETE A GALLERY PICTURE

  async function handleDelete(photo: GalleryPhoto) {
    if (!user || busy) return;

    const confirmed = window.confirm(
      "Delete this picture from your gallery?"
    );

    if (!confirmed) return;

    setDeletingId(photo.id);
    setMessage("");

    try {
      const expectedPaths = [
        `listener-galleries/${user.uid}/${photo.id}.jpg`,
        `listener-galleries/${user.uid}/${photo.id}.png`,
        `listener-galleries/${user.uid}/${photo.id}.webp`,
      ];

      if (
        !expectedPaths.includes(photo.storagePath)
      ) {
        throw new Error(
          "Invalid gallery storage path."
        );
      }

      // Delete the Storage file first.

      await deleteObject(
        ref(storage, photo.storagePath)
      );

      // Delete the Firestore record.

      await deleteDoc(
        doc(
          db,
          "listenerGalleries",
          user.uid,
          "photos",
          photo.id
        )
      );

      if (selectedPhoto?.id === photo.id) {
        setSelectedPhoto(null);
      }

      setMessage(
        "Picture deleted successfully."
      );
    } catch (error) {
      console.error(
        "Gallery deletion failed:",
        error
      );

      setMessage(
        "Unable to completely delete this picture. Please try again."
      );
    } finally {
      setDeletingId("");
    }
  }

  // LOADING ACCOUNT

  if (checking) {
    return (
      <section className="rounded-xl bg-gray-950 p-6 text-center text-gray-400">
        Checking your account...
      </section>
    );
  }

  // SIGNED OUT

  if (!user) {
    return null;
  }

  return (
    <section className="mt-10 border-t border-gray-800 pt-8">

      {/* GALLERY HEADER */}

      <h2 className="text-2xl font-bold text-red-500">
        📸 PHOTO GALLERY
      </h2>

      <p className="mt-3 text-sm leading-6 text-gray-400">
        Upload and manage your personal pictures.
        Your gallery is private by default.
      </p>

      {/* UPLOAD CONTROLS */}

      <div className="mt-6 rounded-xl border border-gray-800 bg-gray-900 p-5">

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          onChange={handleFileChange}
          disabled={busy}
          className="hidden"
          aria-label="Choose gallery pictures"
        />

        <button
          type="button"
          onClick={() =>
            fileInputRef.current?.click()
          }
          disabled={busy}
          className="w-full rounded-lg bg-gray-700 px-6 py-3 font-bold hover:bg-gray-600 disabled:opacity-50"
        >
          CHOOSE GALLERY PICTURES
        </button>

        {selectedFiles.length > 0 && (
          <div className="mt-5">

            <p className="text-center text-sm text-gray-300">
              {selectedFiles.length} picture(s) selected
            </p>

            <button
              type="button"
              onClick={() => void handleUpload()}
              disabled={busy}
              className="mt-4 w-full rounded-lg bg-red-600 px-6 py-3 font-bold hover:bg-red-700 disabled:opacity-50"
            >
              {uploading
                ? "UPLOADING..."
                : "UPLOAD PICTURES"}
            </button>

          </div>
        )}

        <p className="mt-4 text-center text-xs text-gray-500">
          JPG, PNG, or WebP. Under 5 MB each.
          Up to 10 pictures per upload.
        </p>

      </div>

      {/* STATUS MESSAGE */}

      {message && (
        <p
          role="status"
          className="mt-5 text-center text-sm text-gray-300"
        >
          {message}
        </p>
      )}

      {/* LOADING */}

      {loading && (
        <p className="mt-8 text-center text-gray-400">
          Loading your gallery...
        </p>
      )}

      {/* EMPTY GALLERY */}

      {!loading && photos.length === 0 && (
        <div className="mt-8 rounded-xl border border-gray-800 bg-gray-900 p-8 text-center">

          <p className="text-5xl">
            🖼️
          </p>

          <h3 className="mt-4 text-xl font-bold">
            Your gallery is empty
          </h3>

          <p className="mt-3 text-sm text-gray-400">
            Upload your first picture to get started.
          </p>

        </div>
      )}

      {/* PHOTO GRID */}

      {!loading && displayPhotos.length > 0 && (
        <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3">

          {displayPhotos.map((photo) => (
            <div
              key={photo.id}
              className="overflow-hidden rounded-xl border border-gray-800 bg-gray-900"
            >

              {/* PHOTO THUMBNAIL */}

              <button
                type="button"
                onClick={() =>
                  setSelectedPhoto(photo)
                }
                className="block w-full"
                aria-label="Enlarge gallery picture"
              >
                <img
                  src={photo.url}
                  alt="Gallery picture"
                  className="h-40 w-full object-cover sm:h-48"
                />
              </button>

              {/* DELETE BUTTON */}

              <button
                type="button"
                onClick={() =>
                  void handleDelete(photo)
                }
                disabled={busy}
                className="w-full bg-red-950 px-4 py-3 text-sm font-bold text-red-300 hover:bg-red-900 disabled:opacity-50"
              >
                {deletingId === photo.id
                  ? "DELETING..."
                  : "🗑️ DELETE"}
              </button>

            </div>
          ))}

        </div>
      )}

      {/* ENLARGED PHOTO VIEWER */}

      {selectedPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Gallery photo viewer"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 p-4"
        >

          <div className="w-full max-w-4xl">

            <div className="mb-4 text-right">

              <button
                type="button"
                onClick={() =>
                  setSelectedPhoto(null)
                }
                className="rounded-lg bg-red-600 px-5 py-3 font-bold hover:bg-red-700"
              >
                ✕ CLOSE
              </button>

            </div>

            <img
              src={selectedPhoto.url}
              alt="Enlarged gallery picture"
              className="mx-auto max-h-[75vh] max-w-full rounded-xl object-contain"
            />

          </div>

        </div>
      )}

    </section>
  );
}