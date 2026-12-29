import { Readable } from "node:stream";

import {
  adminDb,
  adminStorage,
} from "../../../../../lib/firebase-admin";

const STATION_ID = "monroe-la";

const MAX_RANGE_BYTES = 2 * 1024 * 1024;
const TRANSITION_GRACE_MS = 15000;

function denied(status: number, message: string) {
  return Response.json(
    { error: message },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

export async function GET(
  request: Request,
  context: {
    params: Promise<{ songId: string }>;
  }
) {
  try {
    const { songId } = await context.params;

    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(songId)) {
      return denied(400, "Invalid song ID.");
    }

    const playbackSnapshot = await adminDb
      .collection("stationPlayback")
      .doc(STATION_ID)
      .get();

    if (!playbackSnapshot.exists) {
      return denied(404, "Station schedule unavailable.");
    }

    const playback = playbackSnapshot.data();

    if (!playback) {
      return denied(404, "Station schedule unavailable.");
    }

    const startMs =
      playback.currentStartTime?.toMillis?.();

    const endMs =
      playback.currentEndTime?.toMillis?.();

    const now = Date.now();

    if (
      !Number.isFinite(startMs) ||
      !Number.isFinite(endMs)
    ) {
      return denied(403, "Invalid playback schedule.");
    }

    const isCurrentSong =
      playback.currentSongId === songId &&
      now >= startMs &&
      now < endMs;

    const isTransitionGrace =
      playback.currentSongId === songId &&
      now >= endMs &&
      now < endMs + TRANSITION_GRACE_MS;

    if (!isCurrentSong && !isTransitionGrace) {
      return denied(403, "Song is not currently authorized.");
    }

    const stationSnapshot = await adminDb
      .collection("stations")
      .doc(STATION_ID)
      .get();

    if (
      !stationSnapshot.exists ||
      stationSnapshot.data()?.active !== true
    ) {
      return denied(403, "Station unavailable.");
    }

    const songSnapshot = await adminDb
      .collection("songs")
      .doc(songId)
      .get();

    if (!songSnapshot.exists) {
      return denied(404, "Song not found.");
    }

    const song = songSnapshot.data();

    if (
      !song ||
      song.published !== true ||
      song.rotationEnabled !== true ||
      !Array.isArray(song.stationIds) ||
      !song.stationIds.includes(STATION_ID)
    ) {
      return denied(403, "Song is not approved for Monroe.");
    }

    const storagePath = song.storagePath;

    if (
      typeof storagePath !== "string" ||
      !new RegExp(
        `^music-library/${songId}/[a-zA-Z0-9_-]+\\.mp3$`
      ).test(storagePath)
    ) {
      return denied(403, "Invalid audio storage path.");
    }

    const audioFile = adminStorage
      .bucket()
      .file(storagePath);

    const [metadata] = await audioFile.getMetadata();

    const fileSize = Number(metadata.size);

    if (!Number.isSafeInteger(fileSize) || fileSize <= 0) {
      return denied(500, "Invalid audio file.");
    }

    const rangeHeader = request.headers.get("range");

    let start = 0;
    let end = Math.min(fileSize - 1, MAX_RANGE_BYTES - 1);

    if (rangeHeader) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(
        rangeHeader.trim()
      );

      if (!match) {
        return denied(416, "Unsupported range.");
      }

      start = Number(match[1]);

      if (!Number.isSafeInteger(start) || start >= fileSize) {
        return denied(416, "Range unavailable.");
      }

      const requestedEnd = match[2]
        ? Number(match[2])
        : fileSize - 1;

      if (
        !Number.isSafeInteger(requestedEnd) ||
        requestedEnd < start
      ) {
        return denied(416, "Invalid range.");
      }

      end = Math.min(
        requestedEnd,
        fileSize - 1,
        start + MAX_RANGE_BYTES - 1
      );
    }

    const length = end - start + 1;

    const nodeStream = audioFile.createReadStream({
      start,
      end,
    });

    const webStream = Readable.toWeb(
      nodeStream
    ) as ReadableStream<Uint8Array>;

    return new Response(webStream, {
      status: 206,
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": String(length),
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Accept-Ranges": "bytes",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Audio delivery failed:", error);

    return denied(500, "Unable to deliver audio.");
  }
}