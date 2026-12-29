"use client";

import { useEffect, useState } from "react";

import {
  getDownloadURL,
  ref,
  uploadBytes,
} from "firebase/storage";

import { auth, storage } from "../lib/firebase";

type ReleaseArtworkUploadProps = {
  releaseId: string;
  onUploaded: (url: string) => void;
};

export default function ReleaseArtworkUpload({
  releaseId,
  onUploaded,
}: ReleaseArtworkUploadProps) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }

    const previewUrl = URL.createObjectURL(file);

    setPreview(previewUrl);

    return () => URL.revokeObjectURL(previewUrl);
  }, [file]);

  function handleFileChange(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const selected = event.target.files?.[0] ?? null;

    setFile(null);
    setMessage("");

    if (!selected) return;

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    if (!allowedTypes.includes(selected.type)) {
      setMessage("Choose a JPG, PNG, or WebP image.");
      event.target.value = "";
      return;
    }

    if (selected.size >= 5 * 1024 * 1024) {
      setMessage("Image must be smaller than 5 MB.");
      event.target.value = "";
      return;
    }

    setFile(selected);
  }

  async function handleUpload() {
    if (!file || !releaseId || uploading) return;

    const currentUser = auth.currentUser;

    if (!currentUser) {
      setMessage("Administrator login required.");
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

      const artworkReference = ref(
        storage,
        `release-artwork/${releaseId}/${uniqueName}.${extension}`
      );

      await uploadBytes(artworkReference, file, {
        contentType: file.type,
      });

      const downloadURL = await getDownloadURL(
        artworkReference
      );

      onUploaded(downloadURL);

      setFile(null);

      setMessage(
        "Cover uploaded! Click SAVE CHANGES to update the release."
      );
    } catch (error) {
      console.error("Artwork upload failed:", error);

      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to upload artwork."
      );
    } finally {
      setUploading(false);
    }
  }

  return (
    <section className="rounded-xl border border-gray-700 bg-gray-950 p-5">

      <h3 className="mb-4 text-xl font-bold text-red-500">
        💿 UPLOAD RELEASE COVER
      </h3>

      <label
        htmlFor="release-artwork-file"
        className="mb-2 block font-semibold"
      >
        Choose cover artwork
      </label>

      <input
        id="release-artwork-file"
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
            COVER PREVIEW
          </p>

          <img
            src={preview}
            alt="Selected release cover preview"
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
        {uploading ? "UPLOADING..." : "⬆ UPLOAD COVER"}
      </button>

      {message && (
        <p role="status" className="mt-4 text-sm text-gray-300">
          {message}
        </p>
      )}

    </section>
  );
}