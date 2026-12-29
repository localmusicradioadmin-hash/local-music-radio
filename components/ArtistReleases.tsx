"use client";

import { useEffect, useState } from "react";

import {
  collection,
  doc,
  getDoc,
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
  const [featuredId, setFeaturedId] = useState<string | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadReleases() {
      setLoading(true);
      setError("");

      try {
        // Find published releases for this artist.
        const releasesQuery = query(
          collection(db, "releases"),
          where("artistId", "==", artistId),
          where("published", "==", true)
        );

        const [releaseSnapshot, artistSnapshot] =
          await Promise.all([
            getDocs(releasesQuery),
            getDoc(doc(db, "artists", artistId)),
          ]);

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

        releaseList.sort((a, b) =>
          b.releaseDate.localeCompare(a.releaseDate)
        );

        const artistData = artistSnapshot.exists()
          ? artistSnapshot.data()
          : null;

        if (active) {
          setReleases(releaseList);

          setFeaturedId(
            typeof artistData?.featuredReleaseId === "string"
              ? artistData.featuredReleaseId
              : null
          );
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

    loadReleases();

    return () => {
      active = false;
    };
  }, [artistId]);

  const featuredRelease =
    releases.find((release) => release.id === featuredId) ||
    null;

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
    <div className="mt-12 space-y-12">

      {/* FEATURED RELEASE */}

      {featuredRelease && (
        <section className="rounded-2xl border border-yellow-600 bg-gray-900 p-6 md:p-8">

          <h2 className="mb-6 text-3xl font-bold text-yellow-400">
            ⭐ FEATURED RELEASE
          </h2>

          <div className="grid items-center gap-8 md:grid-cols-2">

            <div className="flex min-h-64 items-center justify-center rounded-xl bg-gray-800 p-4">

              {featuredRelease.artwork ? (
                <img
                  src={featuredRelease.artwork}
                  alt={`${featuredRelease.title} cover artwork`}
                  className="max-h-96 max-w-full rounded-lg object-contain"
                />
              ) : (
                <span className="text-7xl">💿</span>
              )}

            </div>

            <div>

              <p className="font-semibold text-yellow-400">
                {featuredRelease.type}
              </p>

              <h3 className="mt-3 text-4xl font-bold">
                {featuredRelease.title}
              </h3>

              <p className="mt-3 text-gray-400">
                Released: {featuredRelease.releaseDate}
              </p>

              <p className="mt-6 whitespace-pre-line leading-7 text-gray-300">
                {featuredRelease.description ||
                  "Discover this featured project on LOCAL MUSIC RADIO."}
              </p>

            </div>

          </div>

        </section>
      )}

      {/* ALL RELEASES */}

      <section>

        <h2 className="mb-6 text-3xl font-bold text-red-500">
          💿 ALL RELEASES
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

                <div className="p-5">

                  <div className="flex flex-wrap items-center gap-2">

                    <p className="text-sm text-red-400">
                      {release.type}
                    </p>

                    {release.id === featuredId && (
                      <span className="rounded-full bg-yellow-500 px-2 py-1 text-xs font-bold text-black">
                        FEATURED
                      </span>
                    )}

                  </div>

                  <h3 className="mt-3 text-xl font-bold">
                    {release.title}
                  </h3>

                  <p className="mt-2 text-sm text-gray-400">
                    {release.releaseDate}
                  </p>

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