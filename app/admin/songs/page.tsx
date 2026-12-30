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
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";

import {
  deleteObject,
  ref,
  uploadBytesResumable,
} from "firebase/storage";

import { auth, db, storage } from "../../../lib/firebase";

type Artist = {
  id: string;
  name: string;
};

type Release = {
  id: string;
  artistId: string;
  title: string;
};

type Station = {
  id: string;
  name: string;
  active: boolean;
};

type Song = {
  id: string;
  title: string;
  artistId: string;
  releaseId: string;
  storagePath: string;
  published: boolean;
  rotationEnabled: boolean;
  onDemandEnabled: boolean;
  stationIds: string[];
};

function getAudioDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const audio = document.createElement("audio");
    const url = URL.createObjectURL(file);

    let finished = false;

    const cleanup = () => {
      clearTimeout(timeout);
      audio.removeAttribute("src");
      audio.load();
      URL.revokeObjectURL(url);
    };

    const fail = () => {
      if (finished) return;

      finished = true;
      cleanup();

      reject(new Error("Unable to read MP3 duration."));
    };

    const timeout = setTimeout(fail, 15000);

    audio.preload = "metadata";

    audio.onloadedmetadata = () => {
      if (finished) return;

      const duration = audio.duration;

      if (!Number.isFinite(duration) || duration <= 0) {
        fail();
        return;
      }

      finished = true;
      cleanup();

      resolve(Math.ceil(duration));
    };

    audio.onerror = fail;
    audio.src = url;
    audio.load();
  });
}

export default function ManageSongsPage() {
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [checking, setChecking] = useState(true);

  const [artists, setArtists] = useState<Artist[]>([]);
  const [releases, setReleases] = useState<Release[]>([]);
  const [stations, setStations] = useState<Station[]>([]);
  const [songs, setSongs] = useState<Song[]>([]);

  const [editingId, setEditingId] = useState<string | null>(
    null
  );

  const [title, setTitle] = useState("");
  const [artistId, setArtistId] = useState("");
  const [releaseId, setReleaseId] = useState("");
  const [stationIds, setStationIds] = useState<string[]>([]);

  const [published, setPublished] = useState(false);
  const [rotationEnabled, setRotationEnabled] =
    useState(false);

  const [onDemandEnabled, setOnDemandEnabled] =
    useState(false);

  const [file, setFile] = useState<File | null>(null);

  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");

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
          console.error(
            "Admin verification failed:",
            error
          );

          if (active) {
            setMessage(
              "Unable to verify administrator access."
            );
          }
        } finally {
          if (active) {
            setChecking(false);
          }
        }
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  async function loadData() {
    const [
      artistSnap,
      releaseSnap,
      stationSnap,
      songSnap,
    ] = await Promise.all([
      getDocs(collection(db, "artists")),
      getDocs(collection(db, "releases")),
      getDocs(collection(db, "stations")),
      getDocs(collection(db, "songs")),
    ]);

    const artistList: Artist[] = artistSnap.docs.map(
      (item) => ({
        id: item.id,
        name: String(
          item.data().name || "Unnamed Artist"
        ),
      })
    );

    const releaseList: Release[] = releaseSnap.docs.map(
      (item) => ({
        id: item.id,
        artistId: String(item.data().artistId || ""),
        title: String(item.data().title || ""),
      })
    );

    const stationList: Station[] = stationSnap.docs.map(
      (item) => ({
        id: item.id,
        name: String(
          item.data().name || item.id
        ),
        active: item.data().active === true,
      })
    );

    const songList: Song[] = songSnap.docs.map(
      (item) => {
        const data = item.data();

        return {
          id: item.id,
          title: String(data.title || ""),
          artistId: String(data.artistId || ""),
          releaseId: String(data.releaseId || ""),
          storagePath: String(data.storagePath || ""),
          published: data.published === true,
          rotationEnabled:
            data.rotationEnabled === true,
          onDemandEnabled:
            data.onDemandEnabled === true,
          stationIds: Array.isArray(data.stationIds)
            ? data.stationIds.filter(
                (id: unknown): id is string =>
                  typeof id === "string"
              )
            : [],
        };
      }
    );

    artistList.sort((a, b) =>
      a.name.localeCompare(b.name)
    );

    stationList.sort((a, b) =>
      a.name.localeCompare(b.name)
    );

    songList.sort((a, b) =>
      a.title.localeCompare(b.title)
    );

    setArtists(artistList);
    setReleases(releaseList);
    setStations(stationList);
    setSongs(songList);
  }

  useEffect(() => {
    if (!isAdmin) {
      setArtists([]);
      setReleases([]);
      setStations([]);
      setSongs([]);
      return;
    }

    loadData().catch((error) => {
      console.error(
        "Unable to load library:",
        error
      );

      setMessage(
        "Unable to load music library data."
      );
    });
  }, [isAdmin]);

  const availableReleases = releases.filter(
    (release) => release.artistId === artistId
  );

  function resetForm() {
    setEditingId(null);
    setTitle("");
    setArtistId("");
    setReleaseId("");
    setStationIds([]);

    setPublished(false);
    setRotationEnabled(false);
    setOnDemandEnabled(false);

    setFile(null);
    setProgress(0);

    const input = document.getElementById(
      "song-file"
    ) as HTMLInputElement | null;

    if (input) {
      input.value = "";
    }
  }

  function handleEdit(song: Song) {
    setEditingId(song.id);
    setTitle(song.title);
    setArtistId(song.artistId);
    setReleaseId(song.releaseId);
    setStationIds([...song.stationIds]);

    setPublished(song.published);
    setRotationEnabled(song.rotationEnabled);
    setOnDemandEnabled(song.onDemandEnabled);

    setFile(null);
    setProgress(0);
    setMessage("");

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }

  function toggleStation(stationId: string) {
    setStationIds((previous) =>
      previous.includes(stationId)
        ? previous.filter(
            (id) => id !== stationId
          )
        : [...previous, stationId]
    );
  }

  function handleFileChange(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const selected =
      event.target.files?.[0] ?? null;

    setFile(null);
    setMessage("");

    if (!selected) return;

    if (
      !selected.name.toLowerCase().endsWith(".mp3") ||
      selected.type !== "audio/mpeg"
    ) {
      setMessage(
        "Please choose a valid MP3 file."
      );

      event.target.value = "";
      return;
    }

    if (
      selected.size === 0 ||
      selected.size >= 100 * 1024 * 1024
    ) {
      setMessage(
        "MP3 must be smaller than 100 MB."
      );

      event.target.value = "";
      return;
    }

    setFile(selected);
  }

  async function handleSave(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (uploading || !user || !isAdmin) return;

    if (!title.trim() || !artistId) {
      setMessage(
        "Enter a song title and select an artist."
      );
      return;
    }

    if (
      !artists.some(
        (artist) => artist.id === artistId
      )
    ) {
      setMessage(
        "Please select a valid artist."
      );
      return;
    }

    if (
      releaseId &&
      !releases.some(
        (release) =>
          release.id === releaseId &&
          release.artistId === artistId
      )
    ) {
      setMessage(
        "Selected release does not belong to this artist."
      );
      return;
    }

    if (!editingId && !file) {
      setMessage("Choose an MP3 file.");
      return;
    }

    if (
      stationIds.some(
        (id) =>
          !stations.some(
            (station) =>
              station.id === id &&
              station.active
          )
      )
    ) {
      setMessage(
        "Select only active stations."
      );
      return;
    }

    if (
      rotationEnabled &&
      (!published || stationIds.length === 0)
    ) {
      setMessage(
        "Publish the song and select a station before enabling rotation."
      );
      return;
    }

    if (onDemandEnabled && !published) {
      setMessage(
        "Publish the song before enabling on-demand playback."
      );
      return;
    }

    setUploading(true);
    setMessage("");

    let uploadedPath = "";

    try {
      const token =
        await user.getIdTokenResult(true);

      if (token.claims.admin !== true) {
        throw new Error(
          "Administrator access required."
        );
      }

      if (editingId) {
        await updateDoc(
          doc(db, "songs", editingId),
          {
            title: title.trim(),
            artistId,
            releaseId: releaseId || null,
            stationIds,
            published,
            rotationEnabled,
            onDemandEnabled,
            updatedAt: serverTimestamp(),
            updatedBy: user.uid,
          }
        );

        setMessage(
          "Song updated successfully!"
        );
      } else {
        if (!file) {
          throw new Error(
            "MP3 file required."
          );
        }

        const duration =
          await getAudioDuration(file);

        const songRef = doc(
          collection(db, "songs")
        );

        uploadedPath =
          `music-library/${songRef.id}/${crypto.randomUUID()}.mp3`;

        const audioRef = ref(
          storage,
          uploadedPath
        );

        await new Promise<void>(
          (resolve, reject) => {
            const task = uploadBytesResumable(
              audioRef,
              file,
              {
                contentType: "audio/mpeg",
              }
            );

            task.on(
              "state_changed",
              (snapshot) => {
                setProgress(
                  Math.round(
                    (snapshot.bytesTransferred /
                      snapshot.totalBytes) *
                      100
                  )
                );
              },
              reject,
              () => resolve()
            );
          }
        );

        await setDoc(songRef, {
          title: title.trim(),
          artistId,
          releaseId: releaseId || null,
          storagePath: uploadedPath,
          fileName: file.name,
          contentType: "audio/mpeg",
          fileSize: file.size,
          duration,
          published,
          rotationEnabled,
          onDemandEnabled,
          stationIds,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
        });

        setMessage(
          "Song uploaded and saved successfully!"
        );
      }

      resetForm();

      try {
        await loadData();
      } catch (refreshError) {
        console.error(
          "Library refresh failed:",
          refreshError
        );

        setMessage(
          "Song saved, but the library could not refresh. Reload the page."
        );
      }
    } catch (error) {
      console.error(
        "Unable to save song:",
        error
      );

      if (uploadedPath) {
        try {
          await deleteObject(
            ref(storage, uploadedPath)
          );
        } catch (cleanupError) {
          console.error(
            "Upload cleanup failed:",
            cleanupError
          );
        }
      }

      setMessage(
        error instanceof Error
          ? `Unable to save song: ${error.message}`
          : "Unable to save song."
      );
    } finally {
      setUploading(false);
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

        <Link
          href="/admin"
          className="mt-5 inline-block text-red-400"
        >
          Return to Login
        </Link>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-black p-6 text-white md:p-10">
      <div className="mx-auto max-w-5xl">

        <header className="mb-10">
          <Link
            href="/admin"
            className="text-red-500"
          >
            ← Back to Control Center
          </Link>

          <h1 className="mt-6 text-4xl font-bold">
            MANAGE SONGS
          </h1>

          <p className="mt-3 text-gray-400">
            LOCAL MUSIC RADIO MUSIC LIBRARY
          </p>
        </header>

        <section className="rounded-2xl bg-gray-900 p-6">

          <h2 className="mb-6 text-2xl font-bold text-red-500">
            {editingId
              ? "✏️ EDIT SONG"
              : "🎵 UPLOAD NEW SONG"}
          </h2>

          <form
            onSubmit={handleSave}
            className="space-y-5"
          >

            {/* SONG TITLE */}

            <div>
              <label
                htmlFor="song-title"
                className="mb-2 block"
              >
                Song Title
              </label>

              <input
                id="song-title"
                value={title}
                onChange={(event) =>
                  setTitle(event.target.value)
                }
                required
                maxLength={150}
                disabled={uploading}
                className="w-full rounded-lg border border-gray-700 bg-black p-3"
              />
            </div>

            {/* ARTIST */}

            <div>
              <label
                htmlFor="song-artist"
                className="mb-2 block"
              >
                Select Artist
              </label>

              <select
                id="song-artist"
                value={artistId}
                disabled={uploading}
                required
                onChange={(event) => {
                  setArtistId(
                    event.target.value
                  );

                  setReleaseId("");
                }}
                className="w-full rounded-lg border border-gray-700 bg-black p-3"
              >
                <option value="">
                  Choose an artist
                </option>

                {artists.map((artist) => (
                  <option
                    key={artist.id}
                    value={artist.id}
                  >
                    {artist.name}
                  </option>
                ))}
              </select>
            </div>

            {/* RELEASE */}

            <div>
              <label
                htmlFor="song-release"
                className="mb-2 block"
              >
                Assign to Release (Optional)
              </label>

              <select
                id="song-release"
                value={releaseId}
                disabled={
                  uploading || !artistId
                }
                onChange={(event) =>
                  setReleaseId(
                    event.target.value
                  )
                }
                className="w-full rounded-lg border border-gray-700 bg-black p-3"
              >
                <option value="">
                  No release selected
                </option>

                {availableReleases.map(
                  (release) => (
                    <option
                      key={release.id}
                      value={release.id}
                    >
                      {release.title}
                    </option>
                  )
                )}
              </select>
            </div>

            {/* MP3 UPLOAD */}

            {!editingId && (
              <div>
                <label
                  htmlFor="song-file"
                  className="mb-2 block"
                >
                  Choose MP3 File
                </label>

                <input
                  id="song-file"
                  type="file"
                  accept=".mp3,audio/mpeg"
                  disabled={uploading}
                  onChange={handleFileChange}
                  className="block w-full text-sm text-gray-300"
                />

                {file && (
                  <p className="mt-2 text-sm text-green-400">
                    Selected: {file.name}
                  </p>
                )}
              </div>
            )}

            {/* RADIO STATIONS */}

            <fieldset className="rounded-xl border border-gray-700 p-4">

              <legend className="px-2 font-bold text-red-400">
                RADIO STATIONS
              </legend>

              {stations.length === 0 ? (
                <p className="text-gray-400">
                  No stations available.
                </p>
              ) : (
                <div className="space-y-3">
                  {stations.map(
                    (station) => (
                      <label
                        key={station.id}
                        className="flex items-center gap-3"
                      >
                        <input
                          type="checkbox"
                          checked={stationIds.includes(
                            station.id
                          )}
                          disabled={
                            uploading ||
                            !station.active
                          }
                          onChange={() =>
                            toggleStation(
                              station.id
                            )
                          }
                        />

                        {station.name}

                        {!station.active && (
                          <span className="text-xs text-gray-500">
                            Inactive
                          </span>
                        )}
                      </label>
                    )
                  )}
                </div>
              )}

            </fieldset>

            {/* PUBLISH */}

            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={published}
                disabled={uploading}
                onChange={(event) => {
                  setPublished(
                    event.target.checked
                  );

                  if (
                    !event.target.checked
                  ) {
                    setRotationEnabled(false);
                    setOnDemandEnabled(false);
                  }
                }}
              />

              Publish Song
            </label>

            {/* RADIO ROTATION */}

            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={rotationEnabled}
                disabled={
                  uploading ||
                  !published ||
                  stationIds.length === 0
                }
                onChange={(event) =>
                  setRotationEnabled(
                    event.target.checked
                  )
                }
              />

              Enable Radio Rotation
            </label>

            {/* ON-DEMAND PLAYBACK */}

            <div className="rounded-xl border border-red-900 bg-black p-5">

              <label className="flex items-center gap-3 font-bold">

                <input
                  type="checkbox"
                  checked={onDemandEnabled}
                  disabled={
                    uploading || !published
                  }
                  onChange={(event) =>
                    setOnDemandEnabled(
                      event.target.checked
                    )
                  }
                />

                🎧 Enable On-Demand Playback

              </label>

              <p className="mt-3 text-sm text-gray-400">
                Allow signed-in listeners to play
                this song from Liked Songs and
                personal playlists.
              </p>

              <p className="mt-2 text-xs text-yellow-400">
                Only enable this when the artist
                has approved personal playback.
              </p>

            </div>

            <p className="text-sm text-gray-400">
              Radio Rotation and On-Demand Playback
              are separate permissions.
              Enabling either option does not
              change the other.
            </p>

            {/* UPLOAD PROGRESS */}

            {uploading && progress > 0 && (
              <div>
                <p className="mb-2">
                  Uploading: {progress}%
                </p>

                <progress
                  value={progress}
                  max={100}
                  className="w-full"
                />
              </div>
            )}

            {/* FORM BUTTONS */}

            <div className="flex flex-wrap gap-3">

              <button
                type="submit"
                disabled={uploading}
                className="rounded-lg bg-red-600 px-6 py-3 font-bold disabled:opacity-50"
              >
                {uploading
                  ? "SAVING..."
                  : editingId
                    ? "💾 SAVE CHANGES"
                    : "⬆ UPLOAD SONG"}
              </button>

              {editingId && (
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => {
                    resetForm();
                    setMessage(
                      "Editing canceled."
                    );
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

        {/* MUSIC LIBRARY */}

        <section className="mt-10">

          <h2 className="mb-6 text-2xl font-bold">
            MUSIC LIBRARY
          </h2>

          {songs.length === 0 ? (
            <p className="text-gray-400">
              No songs uploaded yet.
            </p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">

              {songs.map((song) => {
                const artist = artists.find(
                  (item) =>
                    item.id === song.artistId
                );

                return (
                  <article
                    key={song.id}
                    className="rounded-xl bg-gray-900 p-5"
                  >

                    <h3 className="text-xl font-bold">
                      {song.title}
                    </h3>

                    <p className="mt-2 text-gray-400">
                      {artist?.name ||
                        "Unknown Artist"}
                    </p>

                    <p className="mt-3 text-sm">
                      {song.published
                        ? "🟢 Published"
                        : "⚪ Unpublished"}
                    </p>

                    <p className="mt-2 text-sm text-gray-400">
                      Rotation:{" "}
                      {song.rotationEnabled
                        ? "Enabled"
                        : "Disabled"}
                    </p>

                    <p className="mt-2 text-sm text-gray-400">
                      On-Demand:{" "}
                      <span
                        className={
                          song.onDemandEnabled
                            ? "text-green-400"
                            : "text-gray-500"
                        }
                      >
                        {song.onDemandEnabled
                          ? "Enabled"
                          : "Disabled"}
                      </span>
                    </p>

                    <p className="mt-2 text-sm text-gray-400">
                      Stations:{" "}
                      {song.stationIds.length
                        ? song.stationIds
                            .map(
                              (id) =>
                                stations.find(
                                  (station) =>
                                    station.id === id
                                )?.name || id
                            )
                            .join(", ")
                        : "None"}
                    </p>

                    <button
                      type="button"
                      onClick={() =>
                        handleEdit(song)
                      }
                      className="mt-5 rounded-lg bg-red-600 px-5 py-3 font-bold"
                    >
                      ✏️ EDIT SONG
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