import { cookies } from "next/headers";
import { getAuth } from "firebase-admin/auth";

import adminApp, {
  adminDb,
} from "../../../../../lib/firebase-admin";

type SharedSong = {
  id: string;
  title: string;
  artistName: string;
  artistId: string | null;
  artwork: string;
  onDemandEnabled: boolean;
};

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

export async function GET(
  request: Request,
  context: {
    params: Promise<{ userId: string }>;
  }
) {
  // VERIFY WEBSITE SESSION

  const cookieStore = await cookies();
  const session = cookieStore.get("lmr_session")?.value;

  if (!session) {
    return errorResponse(401, "Sign in required.");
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

  // VALIDATE MEMBER ID

  const { userId } = await context.params;

  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(userId)) {
    return errorResponse(400, "Invalid member ID.");
  }

  const isOwner = viewerId === userId;

  try {
    // CHECK PRIVACY SETTINGS

    if (!isOwner) {
      const privacySnapshot = await adminDb
        .collection("listenerPrivacy")
        .doc(userId)
        .get();

      if (
        !privacySnapshot.exists ||
        privacySnapshot.data()?.shareLikedSongs !== true
      ) {
        return errorResponse(
          403,
          "This member's liked songs are private."
        );
      }
    }

    // LOAD MEMBER FAVORITES

    const favoritesSnapshot = await adminDb
      .collection("listenerFavorites")
      .doc(userId)
      .collection("songs")
      .orderBy("createdAt", "desc")
      .limit(100)
      .get();

    const favorites = favoritesSnapshot.docs;

    // LOAD APPROVED SONG INFORMATION

    const results = await Promise.all(
      favorites.map(async (favorite) => {
        const songId = favorite.id;

        if (!/^[a-zA-Z0-9_-]{1,128}$/.test(songId)) {
          return null;
        }

        const songSnapshot = await adminDb
          .collection("songs")
          .doc(songId)
          .get();

        if (!songSnapshot.exists) {
          return null;
        }

        const song = songSnapshot.data();

        if (!song || song.published !== true) {
          return null;
        }

        let artistName = "Unknown Artist";
        let artistId: string | null = null;
        let artwork = "";

        // LOAD ARTIST DETAILS

        if (
          typeof song.artistId === "string" &&
          /^[a-zA-Z0-9_-]{1,128}$/.test(song.artistId)
        ) {
          const artistSnapshot = await adminDb
            .collection("artists")
            .doc(song.artistId)
            .get();

          if (
            artistSnapshot.exists &&
            artistSnapshot.data()?.published === true
          ) {
            artistId = song.artistId;
            artistName = String(
              artistSnapshot.data()?.name ||
                "Unknown Artist"
            );

            artwork = String(
              artistSnapshot.data()?.image || ""
            );
          }
        }

        // LOAD RELEASE ARTWORK

        if (
          typeof song.releaseId === "string" &&
          /^[a-zA-Z0-9_-]{1,128}$/.test(song.releaseId)
        ) {
          const releaseSnapshot = await adminDb
            .collection("releases")
            .doc(song.releaseId)
            .get();

          if (
            releaseSnapshot.exists &&
            releaseSnapshot.data()?.published === true &&
            releaseSnapshot.data()?.artwork
          ) {
            artwork = String(
              releaseSnapshot.data()?.artwork
            );
          }
        }

        return {
          id: songId,
          title: String(song.title || "Untitled Song"),
          artistName,
          artistId,
          artwork,
          onDemandEnabled:
            song.onDemandEnabled === true,
        } satisfies SharedSong;
      })
    );

    const songs = results.filter(
      (song): song is SharedSong => song !== null
    );

    return Response.json(
      {
        userId,
        isOwner,
        count: songs.length,
        songs,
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
      "Shared liked songs API failed:",
      error
    );

    return errorResponse(
      503,
      "Unable to load liked songs."
    );
  }
}