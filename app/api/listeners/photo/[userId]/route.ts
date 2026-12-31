import { Readable } from "node:stream";

import { cookies } from "next/headers";
import { getAuth } from "firebase-admin/auth";

import adminApp, {
  adminDb,
  adminRealtimeDb,
  adminStorage,
} from "../../../../../lib/firebase-admin";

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
    params: Promise<{ userId: string }>;
  }
) {
  try {
    // VERIFY VIEWER SESSION

    const cookieStore = await cookies();
    const session = cookieStore.get("lmr_session")?.value;

    if (!session) {
      return denied(401, "Sign in required.");
    }

    await getAuth(adminApp).verifySessionCookie(
      session,
      true
    );

    const { userId } = await context.params;

    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(userId)) {
      return denied(400, "Invalid member ID.");
    }

    // CONFIRM MEMBER IS CURRENTLY CONNECTED

    const presenceSnapshot = await adminRealtimeDb
      .ref(`presence/${userId}`)
      .once("value");

    const connections = presenceSnapshot.val();

    if (
      !connections ||
      typeof connections !== "object" ||
      Object.keys(connections).length === 0
    ) {
      return denied(404, "Member is not online.");
    }

    // CONFIRM MEMBER OPTED INTO THE DIRECTORY

    const privacySnapshot = await adminDb
      .collection("listenerPrivacy")
      .doc(userId)
      .get();

    if (
      !privacySnapshot.exists ||
      privacySnapshot.data()?.showOnline !== true
    ) {
      return denied(403, "Profile photo unavailable.");
    }

    // LOAD PROFILE PHOTO PATH

    const profileSnapshot = await adminDb
      .collection("listenerProfiles")
      .doc(userId)
      .get();

    if (!profileSnapshot.exists) {
      return denied(404, "Profile unavailable.");
    }

    const photoPath = profileSnapshot.data()?.photoPath;

    const allowedPaths = [
      `listener-photos/${userId}/profile.jpg`,
      `listener-photos/${userId}/profile.png`,
      `listener-photos/${userId}/profile.webp`,
    ];

    if (
      typeof photoPath !== "string" ||
      !allowedPaths.includes(photoPath)
    ) {
      return denied(404, "Profile photo unavailable.");
    }

    // RETRIEVE PHOTO FROM PRIVATE STORAGE

    const photoFile = adminStorage
      .bucket()
      .file(photoPath);

    let metadata;

    try {
      [metadata] = await photoFile.getMetadata();
    } catch {
      return denied(404, "Profile photo unavailable.");
    }

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    const contentType = metadata.contentType || "";

    if (!allowedTypes.includes(contentType)) {
      return denied(403, "Unsupported image type.");
    }

    const fileSize = Number(metadata.size);

    if (
      !Number.isSafeInteger(fileSize) ||
      fileSize <= 0 ||
      fileSize >= 5 * 1024 * 1024
    ) {
      return denied(403, "Invalid image size.");
    }

    // STREAM IMAGE WITHOUT REVEALING STORAGE PATH

    const nodeStream = photoFile.createReadStream();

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
    console.error(
      "Listener photo request failed:",
      error
    );

    return denied(
      401,
      "Unable to retrieve profile photo."
    );
  }
}