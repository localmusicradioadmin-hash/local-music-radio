import { Readable } from "node:stream";

import { getAuth } from "firebase-admin/auth";

import {
  adminDb,
  adminStorage,
} from "../../../../../lib/firebase-admin";

const MAX_RANGE_BYTES = 2 * 1024 * 1024;

function errorResponse(status: number, message: string) {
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
    const { songId } = await context.params;

    // Validate the requested song ID.
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(songId)) {
      return errorResponse(400, "Invalid song ID.");
    }

    // Require a Firebase Authentication ID token.
    const authorization =
      request.headers.get("authorization") || "";

    const tokenMatch =
      /^Bearer ([^\s]+)$/.exec(authorization);

    if (!tokenMatch) {
      return errorResponse(
        401,
        "Sign in to play your music."
      );
    }

    try {
      await getAuth().verifyIdToken(tokenMatch[1], true);
    } catch {
      return errorResponse(
        401,
        "Your session is invalid or expired. Sign in again."
      );
    }

    // Find the requested song.
    const songSnapshot = await adminDb
      .collection("songs")
      .doc(songId)
      .get();

    if (!songSnapshot.exists) {
      return errorResponse(404, "Song not found.");
    }

    const song = songSnapshot.data();

    // On-demand playback requires explicit approval.
    // Do not assume radio approval also grants this permission.
    if (
      !song ||
      song.published !== true ||
      song.onDemandEnabled !== true
    ) {
      return errorResponse(
        403,
        "This song is not available for personal playback."
      );
    }

    // Only accept the song's trusted storage path.
    const storagePath = song.storagePath;

    const expectedPath = new RegExp(
      `^music-library/${songId}/[a-zA-Z0-9_-]+\\.mp3$`
    );

    if (
      typeof storagePath !== "string" ||
      !expectedPath.test(storagePath)
    ) {
      return errorResponse(
        403,
        "Invalid audio storage path."
      );
    }

    const audioFile = adminStorage
      .bucket()
      .file(storagePath);

    let metadata;

    try {
      [metadata] = await audioFile.getMetadata();
    } catch (error) {
      console.error(
        "Personal audio metadata error:",
        error
      );

      const code = (error as { code?: number }).code;

      if (code === 404) {
        return errorResponse(
          404,
          "Audio file unavailable."
        );
      }

      return errorResponse(
        503,
        "Audio storage temporarily unavailable."
      );
    }

    const fileSize = Number(metadata.size);

    if (
      !Number.isSafeInteger(fileSize) ||
      fileSize <= 0
    ) {
      return errorResponse(
        500,
        "Invalid audio file."
      );
    }

    // Support browser byte-range requests.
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
      "Personal audio delivery failed:",
      error
    );

    return errorResponse(
      500,
      "Unable to deliver audio."
    );
  }
}