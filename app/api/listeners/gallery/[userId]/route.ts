import { cookies } from "next/headers";
import { getAuth } from "firebase-admin/auth";

import adminApp, {
  adminDb,
} from "../../../../../lib/firebase-admin";

// ========================================
// RESPONSE HELPERS
// ========================================

function errorResponse(
  status: number,
  message: string
) {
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

type GalleryPhoto = {
  id: string;
  contentType: string;
  createdAt: string | null;
};

// ========================================
// GET SHARED GALLERY
// ========================================

export async function GET(
  request: Request,
  context: {
    params: Promise<{ userId: string }>;
  }
) {
  // ========================================
  // VERIFY VIEWER SESSION
  // ========================================

  const cookieStore = await cookies();

  const session =
    cookieStore.get("lmr_session")?.value;

  if (!session) {
    return errorResponse(
      401,
      "Sign in to view photo galleries."
    );
  }

  let viewerId: string;

  try {
    const decoded = await getAuth(
      adminApp
    ).verifySessionCookie(session, true);

    viewerId = decoded.uid;
  } catch {
    return errorResponse(
      401,
      "Your session is invalid or expired."
    );
  }

  // ========================================
  // VALIDATE GALLERY OWNER
  // ========================================

  const { userId } = await context.params;

  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(userId)) {
    return errorResponse(
      400,
      "Invalid member ID."
    );
  }

  const isOwner = viewerId === userId;

  try {
    // ========================================
    // CHECK GALLERY PRIVACY
    // ========================================

    if (!isOwner) {
      const privacySnapshot = await adminDb
        .collection("listenerPrivacy")
        .doc(userId)
        .get();

      const sharePhotoGallery =
        privacySnapshot.exists &&
        privacySnapshot.data()?.sharePhotoGallery === true;

      // PRIVATE BY DEFAULT

      if (!sharePhotoGallery) {
        return errorResponse(
          403,
          "This member's photo gallery is private."
        );
      }
    }

    // ========================================
    // LOAD GALLERY RECORDS
    // ========================================

    const gallerySnapshot = await adminDb
      .collection("listenerGalleries")
      .doc(userId)
      .collection("photos")
      .orderBy("createdAt", "desc")
      .limit(100)
      .get();

    const photos: GalleryPhoto[] = [];

    // ========================================
    // VALIDATE EACH PHOTO RECORD
    // ========================================

    for (const photoDoc of gallerySnapshot.docs) {
      const data = photoDoc.data();

      const photoId = photoDoc.id;

      if (
        !/^[a-zA-Z0-9_-]{1,128}$/.test(photoId)
      ) {
        continue;
      }

      const contentType =
        typeof data.contentType === "string"
          ? data.contentType
          : "";

      const extensions: Record<string, string> = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
      };

      const extension = extensions[contentType];

      if (!extension) {
        continue;
      }

      // TRUST ONLY THE EXPECTED STORAGE PATH

      const expectedPath =
        `listener-galleries/${userId}/${photoId}.${extension}`;

      if (data.storagePath !== expectedPath) {
        continue;
      }

      const createdAt =
        typeof data.createdAt?.toDate === "function"
          ? data.createdAt.toDate().toISOString()
          : null;

      photos.push({
        id: photoId,
        contentType,
        createdAt,
      });
    }

    // ========================================
    // RETURN PRIVACY-FILTERED GALLERY
    // ========================================

    return Response.json(
      {
        userId,
        isOwner,
        count: photos.length,
        photos,
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      }
    );
  } catch (error) {
    console.error(
      "Gallery API failed:",
      error
    );

    return errorResponse(
      503,
      "Unable to load this photo gallery."
    );
  }
}