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
        "X-Content-Type-Options": "nosniff",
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

    // Validate the requested song ID.
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(songId)) {
      return denied(400, "Invalid song ID.");
    }

    // Load Monroe's shared playback schedule.
    const playbackSnapshot = await adminDb
      .collection("stationPlayback")
      .doc(STATION_ID)
      .get();

    if (!playbackSnapshot.exists) {
      return denied(
        404,
        "Station schedule unavailable."
      );
    }

    const playback = playbackSnapshot.data();

    if (!playback) {
      return denied(
        404,
        "Station schedule unavailable."
      );
    }

    const now = Date.now();

    const startMs =
      playback.currentStartTime?.toMillis?.();

    const endMs =
      playback.currentEndTime?.toMillis?.();

    const previousEndMs =
      playback.previousSongEndTime?.toMillis?.();

    if (
      !Number.isFinite(startMs) ||
      !Number.isFinite(endMs) ||
      endMs <= startMs
    ) {
      return denied(
        403,
        "Invalid playback schedule."
      );
    }

    // Authorize the currently scheduled song.
    const isCurrentSong =
      playback.currentSongId === songId &&
      now >= startMs &&
      now < endMs;

    // Allow the previous song briefly after its end.
    const isPreviousSong =
      typeof playback.previousSongId === "string" &&
      playback.previousSongId === songId &&
      Number.isFinite(previousEndMs) &&
      now >= previousEndMs &&
      now < previousEndMs + TRANSITION_GRACE_MS;

    // Allow a short grace period if the scheduler
    // has not yet advanced the current song.
    const isCurrentTransitionGrace =
      playback.currentSongId === songId &&
      now >= endMs &&
      now < endMs + TRANSITION_GRACE_MS;

    if (
      !isCurrentSong &&
      !isPreviousSong &&
      !isCurrentTransitionGrace
    ) {
      return denied(
        403,
        "Song is not currently authorized."
      );
    }

    // Confirm Monroe is an active station.
    const stationSnapshot = await adminDb
      .collection("stations")
      .doc(STATION_ID)
      .get();

    if (
      !stationSnapshot.exists ||
      stationSnapshot.data()?.active !== true
    ) {
      return denied(
        403,
        "Station unavailable."
      );
    }

    // Confirm the song is approved for Monroe.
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
      return denied(
        403,
        "Song is not approved for Monroe."
      );
    }

    // Only use the trusted Firestore storage path.
    const storagePath = song.storagePath;

    if (
      typeof storagePath !== "string" ||
      !new RegExp(
        `^music-library/${songId}/[a-zA-Z0-9_-]+\\.mp3$`
      ).test(storagePath)
    ) {
      return denied(
        403,
        "Invalid audio storage path."
      );
    }

    const audioFile = adminStorage
      .bucket()
      .file(storagePath);

    // Check whether the MP3 exists.
    let metadata;

    try {
      [metadata] = await audioFile.getMetadata();
    } catch (error) {
      console.error(
        "Audio metadata retrieval failed:",
        error
      );

      const code = (error as { code?: number }).code;

      if (code === 404) {
        return denied(
          404,
          "Audio file unavailable."
        );
      }

      return denied(
        503,
        "Audio storage temporarily unavailable."
      );
    }

    const fileSize = Number(metadata.size);

    if (
      !Number.isSafeInteger(fileSize) ||
      fileSize <= 0
    ) {
      return denied(
        500,
        "Invalid audio file size."
      );
    }

    // Read the requested byte range.
    const rangeHeader = request.headers.get("range");

    let start = 0;

    let end = Math.min(
      fileSize - 1,
      MAX_RANGE_BYTES - 1
    );

    if (rangeHeader) {
      const match = /^bytes=(\d+)-(\d*)$/.exec(
        rangeHeader.trim()
      );

      if (!match) {
        return new Response(null, {
          status: 416,
          headers: {
            "Content-Range": `bytes */${fileSize}`,
            "Accept-Ranges": "bytes",
            "Cache-Control": "no-store",
          },
        });
      }

      start = Number(match[1]);

      if (
        !Number.isSafeInteger(start) ||
        start >= fileSize
      ) {
        return new Response(null, {
          status: 416,
          headers: {
            "Content-Range": `bytes */${fileSize}`,
            "Accept-Ranges": "bytes",
            "Cache-Control": "no-store",
          },
        });
      }

      const requestedEnd = match[2]
        ? Number(match[2])
        : fileSize - 1;

      if (
        !Number.isSafeInteger(requestedEnd) ||
        requestedEnd < start
      ) {
        return new Response(null, {
          status: 416,
          headers: {
            "Content-Range": `bytes */${fileSize}`,
            "Accept-Ranges": "bytes",
            "Cache-Control": "no-store",
          },
        });
      }

      end = Math.min(
        requestedEnd,
        fileSize - 1,
        start + MAX_RANGE_BYTES - 1
      );
    }

    const length = end - start + 1;

    // Stream only the authorized audio range.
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
    console.error(
      "Secure audio delivery failed:",
      error
    );

    return denied(
      500,
      "Unable to deliver audio."
    );
  }
}