import { Readable } from "node:stream";

import { cookies } from "next/headers";
import { io } from "next/cache";

import { getAuth } from "firebase-admin/auth";

import adminApp, {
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

function rangeNotSatisfiable(fileSize: number) {
  return new Response(null, {
    status: 416,
    headers: {
      "Content-Range": `bytes */${fileSize}`,
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function GET(
  request: Request,
  context: {
    params: Promise<{ songId: string }>;
  }
) {
  try {
    // PERFORM AUDIO AUTHORIZATION AT REQUEST TIME
    await io();

    // ========================================
    // VERIFY LISTENER ACCOUNT
    // ========================================

    const cookieStore = await cookies();

    const session =
      cookieStore.get("lmr_session")?.value;

    if (!session) {
      return denied(
        401,
        "Sign in to listen to LOCAL MUSIC RADIO."
      );
    }

    try {
      await getAuth(adminApp).verifySessionCookie(
        session,
        true
      );
    } catch {
      return denied(
        401,
        "Your session is invalid or expired. Please sign in again."
      );
    }

    // ========================================
    // VALIDATE SONG ID
    // ========================================

    const { songId } = await context.params;

    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(songId)) {
      return denied(400, "Invalid song ID.");
    }

    // ========================================
    // LOAD MONROE PLAYBACK SCHEDULE
    // ========================================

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

    // ========================================
    // AUTHORIZE SCHEDULED SONG
    // ========================================

    const isCurrentSong =
      playback.currentSongId === songId &&
      now >= startMs &&
      now < endMs;

    // PREVIOUS SONG TRANSITION GRACE

    const isPreviousSong =
      typeof playback.previousSongId === "string" &&
      playback.previousSongId === songId &&
      Number.isFinite(previousEndMs) &&
      now >= previousEndMs &&
      now < previousEndMs + TRANSITION_GRACE_MS;

    // CURRENT SONG TRANSITION GRACE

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

    // ========================================
    // VERIFY STATION
    // ========================================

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

    // ========================================
    // VERIFY SONG APPROVAL
    // ========================================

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

    // ========================================
    // VERIFY STORAGE PATH
    // ========================================

    const storagePath = song.storagePath;

    const expectedPath = new RegExp(
      `^music-library/${songId}/[a-zA-Z0-9_-]+\\.mp3$`
    );

    if (
      typeof storagePath !== "string" ||
      !expectedPath.test(storagePath)
    ) {
      return denied(
        403,
        "Invalid audio storage path."
      );
    }

    const audioFile = adminStorage
      .bucket()
      .file(storagePath);

    // ========================================
    // CHECK AUDIO FILE
    // ========================================

    let metadata;

    try {
      [metadata] = await audioFile.getMetadata();
    } catch (error) {
      console.error(
        "Audio metadata retrieval failed:",
        error
      );

      const code =
        (error as { code?: number }).code;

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

    // ========================================
    // PROCESS AUDIO BYTE RANGE
    // ========================================

    const rangeHeader =
      request.headers.get("range");

    let start = 0;

    let end = Math.min(
      fileSize - 1,
      MAX_RANGE_BYTES - 1
    );

    if (rangeHeader) {
      const match =
        /^bytes=(\d+)-(\d*)$/.exec(
          rangeHeader.trim()
        );

      if (!match) {
        return rangeNotSatisfiable(fileSize);
      }

      start = Number(match[1]);

      if (
        !Number.isSafeInteger(start) ||
        start >= fileSize
      ) {
        return rangeNotSatisfiable(fileSize);
      }

      const requestedEnd = match[2]
        ? Number(match[2])
        : fileSize - 1;

      if (
        !Number.isSafeInteger(requestedEnd) ||
        requestedEnd < start
      ) {
        return rangeNotSatisfiable(fileSize);
      }

      end = Math.min(
        requestedEnd,
        fileSize - 1,
        start + MAX_RANGE_BYTES - 1
      );
    }

    const length = end - start + 1;

    // ========================================
    // STREAM AUTHORIZED AUDIO
    // ========================================

    const nodeStream =
      audioFile.createReadStream({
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
        "Content-Range":
          `bytes ${start}-${end}/${fileSize}`,
        "Accept-Ranges": "bytes",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });

  } catch (error) {
    console.error(
      "Secure radio audio delivery failed:",
      error
    );

    return denied(
      500,
      "Unable to deliver radio audio."
    );
  }
}