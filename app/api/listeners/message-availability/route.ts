import { cookies } from "next/headers";
import { connection } from "next/server";
import { getAuth } from "firebase-admin/auth";

import adminApp, {
  adminDb,
} from "../../../../lib/firebase-admin";

const NO_CACHE_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

function respond(
  allowed: boolean,
  status = 200
) {
  return Response.json(
    { allowed },
    {
      status,
      headers: NO_CACHE_HEADERS,
    }
  );
}

export async function GET(request: Request) {
  // Wait for an actual incoming request.
  await connection();

  const cookieStore = await cookies();

  const session =
    cookieStore.get("lmr_session")?.value;

  if (!session) {
    return respond(false, 401);
  }

  let senderId: string;

  try {
    const decoded = await getAuth(
      adminApp
    ).verifySessionCookie(session, true);

    senderId = decoded.uid;
  } catch {
    return respond(false, 401);
  }

  const url = new URL(request.url);

  const recipientId =
    url.searchParams.get("recipientId");

  if (
    !recipientId ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(recipientId)
  ) {
    return respond(false, 400);
  }

  if (senderId === recipientId) {
    return respond(false);
  }

  try {
    const [senderPrivacy, recipientPrivacy] =
      await Promise.all([
        adminDb
          .collection("listenerPrivacy")
          .doc(senderId)
          .get(),

        adminDb
          .collection("listenerPrivacy")
          .doc(recipientId)
          .get(),
      ]);

    const senderAllowsMessages =
      senderPrivacy.exists &&
      senderPrivacy.data()?.allowMessages === true;

    const recipientAllowsMessages =
      recipientPrivacy.exists &&
      recipientPrivacy.data()?.allowMessages === true;

    return respond(
      senderAllowsMessages &&
      recipientAllowsMessages
    );
  } catch (error) {
    console.error(
      "Message availability check failed:",
      error
    );

    return respond(false, 503);
  }
}