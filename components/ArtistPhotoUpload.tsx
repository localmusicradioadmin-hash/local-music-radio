"use client";

import { useEffect, useState } from "react";
import {
  getDownloadURL,
  ref,
  uploadBytes,
} from "firebase/storage";

import { auth, storage } from "../lib/firebase";

type ArtistPhotoUploadProps = {
  artistId: string;
  onUploaded: (url: string) => void;
};

export default function ArtistPhotoUpload({
  artistId,
  onUploaded,
}: ArtistPhotoUploadProps) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }

    const url = URL.createObjectURL(file);
    setPreview(url);

    return () => URL.revokeObjectURL(url);
  }, [file]);

  function handleFileChange(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const selected = event.target.files?.[0] ?? null;

    setMessage("");
    setFile(null);

    if (!selected) return;

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    if (!allowedTypes.includes(selected.type)) {
      setMessage("Please select a JPG, PNG, or WebP image.");
      event.target.value = "";
      return;
    }

    if (selected.size >= 5 * 1024 * 1024) {
      setMessage("The image must be smaller than 5 MB.");
      event.target.value = "";
      return;
    }

    setFile(selected);
  }

  async function handleUpload() {
    if (!file || !artistId || uploading) return;

    const currentUser = auth.currentUser;

    if (!currentUser) {
      setMessage("Please sign in as an administrator.");
      return;
    }

    setUploading(true);
    setMessage("");

    try {
      const token = await currentUser.getIdTokenResult(true);

      if (token.claims.admin !== true) {
        throw new Error("Administrator access required.");
      }

      const extension =
        file.type === "image/png"
          ? "png"
          : file.type === "image/webp"
            ? "webp"
            : "jpg";

      const uniqueName = crypto.randomUUID();

      const photoReference = ref(
        storage,
        `artist-photos/${artistId}/${uniqueName}.${extension}`
      );

      await uploadBytes(photoReference, file, {
        contentType: file.type,
      });

      const downloadURL = await getDownloadURL(photoReference);

      onUploaded(downloadURL);

      setFile(null);
      setMessage(
        "Photo uploaded! Click SAVE CHANGES to update the artist profile."
      );
    } catch (error) {
      console.error("Photo upload failed:", error);
      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to upload photograph."
      );
    } finally {
      setUploading(false);
    }
  }

  return (
    <section className="rounded-xl border border-gray-700 bg-gray-950 p-5">

      <h3 className="mb-4 text-xl font-bold text-red-500">
        📸 UPLOAD ARTIST PHOTO
      </h3>

      <label
        htmlFor="artist-photo"
        className="mb-2 block font-semibold"
      >
        Choose a photograph
      </label>

      <input
        id="artist-photo"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleFileChange}
        disabled={uploading}
        className="block w-full text-sm text-gray-300"
      />

      <p className="mt-2 text-xs text-gray-400">
        JPG, PNG, or WebP. Maximum size: less than 5 MB.
      </p>

      {preview && (
        <div className="mt-5 rounded-lg bg-gray-800 p-4">

          <p className="mb-3 text-sm font-semibold">
            PHOTO PREVIEW
          </p>

          <img
            src={preview}
            alt="Selected artist photograph preview"
            className="mx-auto max-h-72 max-w-full rounded-lg object-contain"
          />

        </div>
      )}

      <button
        type="button"
        onClick={handleUpload}
        disabled={!file || uploading}
        className="mt-5 rounded-lg bg-red-600 px-6 py-3 font-bold hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {uploading ? "UPLOADING..." : "⬆ UPLOAD PHOTO"}
      </button>

      {message && (
        <p role="status" className="mt-4 text-sm text-gray-300">
          {message}
        </p>
      )}

    </section>
  );
}
