"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";

import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";

import { db } from "../lib/firebase";
import PersonalMusicPlayer, {
  type PersonalSong,
} from "./PersonalMusicPlayer";

type Visibility = "private" | "unlisted" | "public";

type Playlist = {
  id: string;
  name: string;
  visibility: Visibility;
  songIds: string[];
};

type Props = {
  userId: string;
  songs: PersonalSong[];
};

const MAX_PLAYLIST_SONGS = 200;

export default function CustomPlaylists({
  userId,
  songs,
}: Props) {
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState("");
  const [visibility, setVisibility] =
    useState<Visibility>("private");

  const [selectedId, setSelectedId] = useState("");
  const [playingPlaylistId, setPlayingPlaylistId] =
    useState("");

  const [message, setMessage] = useState("");

  const playlistCollection = useMemo(
    () =>
      collection(
        db,
        "listenerPlaylists",
        userId,
        "playlists"
      ),
    [userId]
  );

  const songMap = useMemo(
    () => new Map(songs.map((song) => [song.id, song])),
    [songs]
  );

  const selectedPlaylist =
    playlists.find((playlist) => playlist.id === selectedId);

  const playingPlaylist =
    playlists.find(
      (playlist) => playlist.id === playingPlaylistId
    );

  const playableSongs = useMemo(
    () =>
      (playingPlaylist?.songIds || [])
        .map((id) => songMap.get(id))
        .filter((song): song is PersonalSong => Boolean(song)),
    [playingPlaylist, songMap]
  );

  useEffect(() => {
    setLoading(true);

    const unsubscribe = onSnapshot(
      playlistCollection,
      (snapshot) => {
        const results: Playlist[] = snapshot.docs.map(
          (item) => {
            const data = item.data();

            const validVisibility: Visibility =
              data.visibility === "public" ||
              data.visibility === "unlisted"
                ? data.visibility
                : "private";

            return {
              id: item.id,
              name: String(data.name || "Untitled Playlist"),
              visibility: validVisibility,
              songIds: Array.isArray(data.songIds)
                ? data.songIds.filter(
                    (id: unknown): id is string =>
                      typeof id === "string"
                  )
                : [],
            };
          }
        );

        setPlaylists(results);
        setLoading(false);
      },
      (error) => {
        console.error("Playlist loading failed:", error);
        setMessage("Unable to load your playlists.");
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [playlistCollection]);

  useEffect(() => {
    if (
      selectedId &&
      !playlists.some((playlist) => playlist.id === selectedId)
    ) {
      setSelectedId("");
    }

    if (
      playingPlaylistId &&
      !playlists.some(
        (playlist) => playlist.id === playingPlaylistId
      )
    ) {
      setPlayingPlaylistId("");
    }
  }, [playlists, selectedId, playingPlaylistId]);

  function playlistRef(playlistId: string) {
    return doc(
      db,
      "listenerPlaylists",
      userId,
      "playlists",
      playlistId
    );
  }

  async function createPlaylist() {
    if (busy) return;

    const trimmedName = name.trim();

    if (!trimmedName || trimmedName.length > 80) {
      setMessage("Playlist name must be 1 to 80 characters.");
      return;
    }

    setBusy(true);
    setMessage("");

    try {
      const newRef = doc(playlistCollection);

      await setDoc(newRef, {
        name: trimmedName,
        visibility,
        songIds: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setName("");
      setVisibility("private");
      setSelectedId(newRef.id);
      setMessage("Playlist created successfully!");
    } catch (error) {
      console.error("Create playlist failed:", error);
      setMessage("Unable to create playlist.");
    } finally {
      setBusy(false);
    }
  }

  async function updatePlaylist(
    playlist: Playlist,
    changes: Partial<
      Pick<Playlist, "name" | "visibility" | "songIds">
    >
  ) {
    if (busy) return false;

    setBusy(true);
    setMessage("");

    try {
      await updateDoc(playlistRef(playlist.id), {
        ...changes,
        updatedAt: serverTimestamp(),
      });

      return true;
    } catch (error) {
      console.error("Playlist update failed:", error);
      setMessage("Unable to update playlist.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function addSong(
    playlist: Playlist,
    songId: string
  ) {
    if (playlist.songIds.includes(songId)) {
      setMessage("This song is already in the playlist.");
      return;
    }

    if (!songMap.has(songId)) {
      setMessage("This song is not available for playback.");
      return;
    }

    if (playlist.songIds.length >= MAX_PLAYLIST_SONGS) {
      setMessage("Playlist limit reached: 200 songs.");
      return;
    }

    const success = await updatePlaylist(playlist, {
      songIds: [...playlist.songIds, songId],
    });

    if (success) {
      setMessage("Song added to playlist!");
    }
  }

  async function removeSong(
    playlist: Playlist,
    songId: string
  ) {
    const success = await updatePlaylist(playlist, {
      songIds: playlist.songIds.filter((id) => id !== songId),
    });

    if (success) {
      setMessage("Song removed from playlist.");
    }
  }

  async function moveSong(
    playlist: Playlist,
    index: number,
    direction: -1 | 1
  ) {
    const target = index + direction;

    if (target < 0 || target >= playlist.songIds.length) {
      return;
    }

    const updated = [...playlist.songIds];

    [updated[index], updated[target]] = [
      updated[target],
      updated[index],
    ];

    await updatePlaylist(playlist, {
      songIds: updated,
    });
  }

  async function changeVisibility(
    playlist: Playlist,
    nextVisibility: Visibility
  ) {
    const success = await updatePlaylist(playlist, {
      visibility: nextVisibility,
    });

    if (success) {
      setMessage("Playlist privacy updated.");
    }
  }

  async function renamePlaylist(playlist: Playlist) {
    const newName = window.prompt(
      "Enter a new playlist name:",
      playlist.name
    );

    if (newName === null) return;

    const trimmed = newName.trim();

    if (!trimmed || trimmed.length > 80) {
      setMessage("Playlist name must be 1 to 80 characters.");
      return;
    }

    const success = await updatePlaylist(playlist, {
      name: trimmed,
    });

    if (success) {
      setMessage("Playlist renamed.");
    }
  }

  async function deletePlaylist(playlist: Playlist) {
    if (busy) return;

    const confirmed = window.confirm(
      `Delete "${playlist.name}"? This cannot be undone.`
    );

    if (!confirmed) return;

    setBusy(true);
    setMessage("");

    try {
      await deleteDoc(playlistRef(playlist.id));

      if (selectedId === playlist.id) {
        setSelectedId("");
      }

      if (playingPlaylistId === playlist.id) {
        setPlayingPlaylistId("");
      }

      setMessage("Playlist deleted.");
    } catch (error) {
      console.error("Playlist deletion failed:", error);
      setMessage("Unable to delete playlist.");
    } finally {
      setBusy(false);
    }
  }

  async function sharePlaylist(playlist: Playlist) {
    if (playlist.visibility === "private") {
      setMessage(
        "Change this playlist to Public or Unlisted before sharing."
      );
      return;
    }

    const url = `${window.location.origin}/playlist/${encodeURIComponent(
      userId
    )}/${encodeURIComponent(playlist.id)}`;

    try {
      await navigator.clipboard.writeText(url);
      setMessage("Playlist link copied!");
    } catch {
      setMessage(
        "Unable to copy the link automatically."
      );
    }
  }

  return (
    <section className="rounded-2xl border border-gray-800 bg-gray-950 p-6 text-white">
      <h2 className="text-2xl font-bold">
        🎵 CUSTOM PLAYLISTS
      </h2>

      <p className="mt-2 text-sm text-gray-400">
        Organize songs from your personal music library.
      </p>

      {/* CREATE PLAYLIST */}

      <div className="mt-6 rounded-xl bg-gray-900 p-5">
        <h3 className="text-lg font-bold">
          ➕ CREATE PLAYLIST
        </h3>

        <div className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="playlist-name"
              className="mb-2 block text-sm"
            >
              Playlist Name
            </label>

            <input
              id="playlist-name"
              type="text"
              maxLength={80}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="My Favorite Tracks"
              disabled={busy}
              className="w-full rounded-lg border border-gray-700 bg-black p-3"
            />
          </div>

          <div>
            <label
              htmlFor="playlist-visibility"
              className="mb-2 block text-sm"
            >
              Privacy
            </label>

            <select
              id="playlist-visibility"
              value={visibility}
              disabled={busy}
              onChange={(event) =>
                setVisibility(event.target.value as Visibility)
              }
              className="w-full rounded-lg border border-gray-700 bg-black p-3"
            >
              <option value="private">Private</option>
              <option value="unlisted">Unlisted</option>
              <option value="public">Public</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => void createPlaylist()}
            disabled={busy}
            className="rounded-lg bg-red-600 px-6 py-3 font-bold disabled:opacity-50"
          >
            {busy ? "PLEASE WAIT..." : "CREATE PLAYLIST"}
          </button>
        </div>
      </div>

      {/* PLAYLIST LIST */}

      <div className="mt-8">
        <h3 className="mb-4 text-xl font-bold">
          MY PLAYLISTS
        </h3>

        {loading ? (
          <p className="text-gray-400">
            Loading playlists...
          </p>
        ) : playlists.length === 0 ? (
          <p className="rounded-xl bg-gray-900 p-6 text-gray-400">
            No custom playlists yet.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {playlists.map((playlist) => (
              <button
                key={playlist.id}
                type="button"
                onClick={() => setSelectedId(playlist.id)}
                className={
                  selectedId === playlist.id
                    ? "rounded-xl border border-red-600 bg-red-950 p-4 text-left"
                    : "rounded-xl border border-gray-800 bg-gray-900 p-4 text-left hover:bg-gray-800"
                }
              >
                <span className="block font-bold">
                  {playlist.name}
                </span>

                <span className="mt-2 block text-sm text-gray-400">
                  {playlist.songIds.length} songs ·{" "}
                  {playlist.visibility}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* SELECTED PLAYLIST */}

      {selectedPlaylist && (
        <div className="mt-8 rounded-xl border border-gray-700 bg-gray-900 p-5">
          <h3 className="text-xl font-bold">
            {selectedPlaylist.name}
          </h3>

          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void renamePlaylist(selectedPlaylist)
              }
              className="rounded-lg bg-gray-700 px-4 py-2"
            >
              ✏️ RENAME
            </button>

            <button
              type="button"
              disabled={busy || selectedPlaylist.songIds.length === 0}
              onClick={() =>
                setPlayingPlaylistId(selectedPlaylist.id)
              }
              className="rounded-lg bg-red-600 px-4 py-2 font-bold disabled:opacity-50"
            >
              ▶ PLAY PLAYLIST
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void sharePlaylist(selectedPlaylist)
              }
              className="rounded-lg bg-gray-700 px-4 py-2"
            >
              🔗 SHARE
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void deletePlaylist(selectedPlaylist)
              }
              className="rounded-lg border border-red-700 px-4 py-2 text-red-400"
            >
              🗑 DELETE
            </button>
          </div>

          <div className="mt-5">
            <label
              htmlFor="edit-playlist-visibility"
              className="mb-2 block text-sm"
            >
              Playlist Privacy
            </label>

            <select
              id="edit-playlist-visibility"
              value={selectedPlaylist.visibility}
              disabled={busy}
              onChange={(event) =>
                void changeVisibility(
                  selectedPlaylist,
                  event.target.value as Visibility
                )
              }
              className="rounded-lg border border-gray-700 bg-black p-3"
            >
              <option value="private">Private</option>
              <option value="unlisted">Unlisted</option>
              <option value="public">Public</option>
            </select>
          </div>

          {/* ADD SONGS */}

          <div className="mt-6">
            <h4 className="font-bold">
              ADD SONGS FROM YOUR LIBRARY
            </h4>

            {songs.length === 0 ? (
              <p className="mt-3 text-sm text-gray-400">
                No approved songs are available.
              </p>
            ) : (
              <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
                {songs
                  .filter(
                    (song) =>
                      !selectedPlaylist.songIds.includes(song.id)
                  )
                  .map((song) => (
                    <div
                      key={song.id}
                      className="flex items-center justify-between gap-3 rounded-lg bg-gray-800 p-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold">
                          {song.title}
                        </p>
                        <p className="truncate text-xs text-gray-400">
                          {song.artistName}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void addSong(selectedPlaylist, song.id)
                        }
                        className="shrink-0 rounded-lg bg-red-600 px-3 py-2 text-sm font-bold disabled:opacity-50"
                      >
                        ADD
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>

          {/* PLAYLIST SONG ORDER */}

          <div className="mt-8">
            <h4 className="mb-3 font-bold">
              PLAYLIST SONGS
            </h4>

            {selectedPlaylist.songIds.length === 0 ? (
              <p className="text-sm text-gray-400">
                This playlist is empty.
              </p>
            ) : (
              <div className="space-y-2">
                {selectedPlaylist.songIds.map((songId, index) => {
                  const song = songMap.get(songId);

                  return (
                    <div
                      key={`${songId}-${index}`}
                      className="flex flex-wrap items-center gap-3 rounded-lg bg-gray-800 p-3"
                    >
                      <span className="text-sm text-gray-400">
                        {index + 1}.
                      </span>

                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">
                          {song?.title || "Song unavailable"}
                        </p>

                        <p className="text-xs text-gray-400">
                          {song?.artistName || ""}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={busy || index === 0}
                        onClick={() =>
                          void moveSong(selectedPlaylist, index, -1)
                        }
                        aria-label={`Move ${song?.title || "song"} up`}
                        className="rounded bg-gray-700 px-3 py-2 disabled:opacity-40"
                      >
                        ↑
                      </button>

                      <button
                        type="button"
                        disabled={
                          busy ||
                          index === selectedPlaylist.songIds.length - 1
                        }
                        onClick={() =>
                          void moveSong(selectedPlaylist, index, 1)
                        }
                        aria-label={`Move ${song?.title || "song"} down`}
                        className="rounded bg-gray-700 px-3 py-2 disabled:opacity-40"
                      >
                        ↓
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void removeSong(selectedPlaylist, songId)
                        }
                        className="rounded border border-red-700 px-3 py-2 text-sm text-red-400 disabled:opacity-50"
                      >
                        REMOVE
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PLAY PLAYLIST */}

      {playingPlaylist && (
        <div className="mt-8">
          <PersonalMusicPlayer
            key={playingPlaylist.id}
            songs={playableSongs}
          />
        </div>
      )}

      {message && (
        <p
          role="status"
          className="mt-6 text-sm text-gray-300"
        >
          {message}
        </p>
      )}

      <p className="mt-6 text-xs text-gray-500">
        Shared playlist pages will be enabled in a later step.
        Your music files remain protected.
      </p>

      <Link
        href="/my-music"
        className="mt-4 inline-block text-sm text-red-400 hover:underline"
      >
        Back to My Music
      </Link>
    </section>
  );
}