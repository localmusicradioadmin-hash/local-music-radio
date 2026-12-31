import { Readable } from "node:stream";

import { cookies } from "next/headers";
import { getAuth } from "firebase-admin/auth";

import adminApp, {
  adminDb,
  adminStorage,
} from "../../../../../../../lib/firebase-admin";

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
    params: Promise<{
      userId: string;
      photoId: string;
    }>;
  }
) {
  // VERIFY VIEWER SESSION

  const cookieStore = await cookies();
  const session = cookieStore.get("lmr_session")?.value;

  if (!session) {
    return denied(401, "Sign in required.");
  }

  let viewerId: string;

  try {
    const decoded = await getAuth(
      adminApp
    ).verifySessionCookie(session, true);

    viewerId = decoded.uid;
  } catch {
    return denied(401, "Invalid or expired session.");
  }

  // VALIDATE REQUESTED IDS

  const { userId, photoId } = await context.params;

  const validId = /^[a-zA-Z0-9_-]{1,128}$/;

  if (
    !validId.test(userId) ||
    !validId.test(photoId)
  ) {
    return denied(400, "Invalid gallery request.");
  }

  try {
    // CHECK OWNER OR GALLERY SHARING

    const isOwner = viewerId === userId;

    if (!isOwner) {
      const privacySnapshot = await adminDb
        .collection("listenerPrivacy")
        .doc(userId)
        .get();

      if (
        !privacySnapshot.exists ||
        privacySnapshot.data()?.sharePhotoGallery !== true
      ) {
        return denied(403, "Gallery is private.");
      }
    }

    // READ TRUSTED PHOTO RECORD

    const photoSnapshot = await adminDb
      .collection("listenerGalleries")
      .doc(userId)
      .collection("photos")
      .doc(photoId)
      .get();

    if (!photoSnapshot.exists) {
      return denied(404, "Photo not found.");
    }

    const photo = photoSnapshot.data();

    const extensions: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
    };

    const contentType =
      typeof photo?.contentType === "string"
        ? photo.contentType
        : "";

    const extension = extensions[contentType];

    if (!extension) {
      return denied(403, "Unsupported image type.");
    }

    const expectedPath =
      `listener-galleries/${userId}/${photoId}.${extension}`;

    if (
      photo?.photoId !== photoId ||
      photo?.storagePath !== expectedPath
    ) {
      return denied(403, "Invalid photo record.");
    }

    // CHECK STORAGE FILE

    const file = adminStorage
      .bucket()
      .file(expectedPath);

    let metadata;

    try {
      [metadata] = await file.getMetadata();
    } catch {
      return denied(404, "Photo unavailable.");
    }

    if (metadata.contentType !== contentType) {
      return denied(403, "Image type mismatch.");
    }

    const fileSize = Number(metadata.size);

    if (
      !Number.isSafeInteger(fileSize) ||
      fileSize <= 0 ||
      fileSize >= 5 * 1024 * 1024
    ) {
      return denied(403, "Invalid image size.");
    }

    // STREAM AUTHORIZED IMAGE

    const nodeStream = file.createReadStream();

    const webStream = Readable.toWeb(
      nodeStream
    ) as ReadableStream<Uint8Array>;

    return new Response(webStream, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(fileSize),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Gallery photo API failed:", error);

    return denied(
      503,
      "Unable to retrieve gallery photo."
    );
  }
}