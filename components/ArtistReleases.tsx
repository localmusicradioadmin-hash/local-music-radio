"use client";

import { useEffect, useState } from "react";

import {
  collection,
  getDocs,
  query,
  where,
} from "firebase/firestore";

import { db } from "../lib/firebase";

type Release = {
  id: string;
  artistId: string;
  title: string;
  type: string;
  releaseDate: string;
  artwork: string;
  description: string;
  published: boolean;
};

type ArtistReleasesProps = {
  artistId: string;
};

export default function ArtistReleases({
  artistId,
}: ArtistReleasesProps) {
  const [releases, setReleases] = useState<Release[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // LOAD ALL PUBLISHED ARTIST RELEASES

  useEffect(() => {
    let active = true;

    async function loadReleases() {
      setLoading(true);
      setError("");
      setReleases([]);

      try {
        const releasesQuery = query(
          collection(db, "releases"),
          where("artistId", "==", artistId),
          where("published", "==", true)
        );

        const releaseSnapshot = await getDocs(releasesQuery);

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

        // NEWEST RELEASES FIRST

        releaseList.sort((a, b) =>
          b.releaseDate.localeCompare(a.releaseDate)
        );

        if (active) {
          setReleases(releaseList);
        }
      } catch (err) {
        console.error("Unable to load releases:", err);

        if (active) {
          setError("Unable to load artist releases.");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadReleases();

    return () => {
      active = false;
    };
  }, [artistId]);

  if (loading) {
    return (
      <p className="mt-10 text-gray-400">
        Loading artist releases...
      </p>
    );
  }

  if (error) {
    return (
      <p className="mt-10 text-red-400">
        {error}
      </p>
    );
  }

  return (
    <div className="mt-12">

      {/* ARTIST RELEASES */}

      <section>

        <h2 className="mb-6 text-3xl font-bold text-red-500">
          💿 ARTIST RELEASES
        </h2>

        {releases.length === 0 ? (

          <p className="rounded-xl bg-gray-900 p-6 text-gray-400">
            No published releases are available yet.
          </p>

        ) : (

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">

            {releases.map((release) => (

              <article
                key={release.id}
                className="overflow-hidden rounded-xl bg-gray-900"
              >

                {/* RELEASE ARTWORK */}

                <div className="flex h-64 items-center justify-center bg-gray-800 p-4">

                  {release.artwork ? (
                    <img
                      src={release.artwork}
                      alt={`${release.title} cover artwork`}
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <span className="text-6xl">💿</span>
                  )}

                </div>

                {/* RELEASE INFORMATION */}

                <div className="p-5">

                  {/* RELEASE TYPE */}

                  <p className="text-sm font-semibold text-red-400">
                    {release.type}
                  </p>

                  {/* RELEASE TITLE */}

                  <h3 className="mt-3 text-xl font-bold">
                    {release.title}
                  </h3>

                  {/* RELEASE DATE */}

                  {release.releaseDate && (
                    <p className="mt-2 text-sm text-gray-400">
                      Released: {release.releaseDate}
                    </p>
                  )}

                  {/* RELEASE DESCRIPTION */}

                  {release.description && (
                    <p className="mt-4 whitespace-pre-line text-sm leading-6 text-gray-300">
                      {release.description}
                    </p>
                  )}

                </div>

              </article>

            ))}

          </div>

        )}

      </section>

    </div>
  );
}