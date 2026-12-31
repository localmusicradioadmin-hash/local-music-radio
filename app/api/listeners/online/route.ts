import { cookies } from "next/headers";
import { getAuth } from "firebase-admin/auth";

import adminApp, {
  adminDb,
  adminRealtimeDb,
} from "../../../../lib/firebase-admin";

function errorResponse(status: number, message: string) {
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

export async function GET() {
  // VERIFY WEBSITE SESSION

  const cookieStore = await cookies();
  const session = cookieStore.get("lmr_session")?.value;

  if (!session) {
    return errorResponse(401, "Sign in required.");
  }

  try {
    await getAuth(adminApp).verifySessionCookie(
      session,
      true
    );
  } catch {
    return errorResponse(
      401,
      "Your session is invalid or expired."
    );
  }

  try {
    // READ ONLINE CONNECTIONS

    const presenceSnapshot = await adminRealtimeDb
      .ref("presence")
      .once("value");

    const presence = presenceSnapshot.val();

    if (!presence || typeof presence !== "object") {
      return Response.json(
        {
          count: 0,
          listeners: [],
        },
        {
          headers: {
            "Cache-Control": "no-store",
          },
        }
      );
    }

    // LIMIT INITIAL DIRECTORY TO 200 ACCOUNTS

    const userIds = Object.keys(presence).slice(0, 200);

    // CHECK EACH LISTENER'S PRIVACY SETTINGS

    const results = await Promise.all(
      userIds.map(async (userId) => {
        const connections = presence[userId];

        if (
          !connections ||
          typeof connections !== "object" ||
          Object.keys(connections).length === 0
        ) {
          return null;
        }

        try {
          const privacySnapshot = await adminDb
            .collection("listenerPrivacy")
            .doc(userId)
            .get();

          // PRIVATE BY DEFAULT

          if (
            !privacySnapshot.exists ||
            privacySnapshot.data()?.showOnline !== true
          ) {
            return null;
          }

          const profileSnapshot = await adminDb
            .collection("listenerProfiles")
            .doc(userId)
            .get();

          const profile = profileSnapshot.exists
            ? profileSnapshot.data()
            : null;

          const displayName =
            typeof profile?.displayName === "string"
              ? profile.displayName
              : "Music Listener";

          const photoPath =
            typeof profile?.photoPath === "string"
              ? profile.photoPath
              : "";

          return {
            id: userId,
            displayName,
            hasPhoto: Boolean(photoPath),
          };
        } catch (error) {
          console.error(
            "Unable to load listener:",
            error
          );

          return null;
        }
      })
    );

    const listeners = results.filter(
      (listener): listener is NonNullable<typeof listener> =>
        listener !== null
    );

    return Response.json(
      {
        count: listeners.length,
        listeners,
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    console.error(
      "Current listeners API failed:",
      error
    );

    return errorResponse(
      503,
      "Unable to load current listeners."
    );
  }
}