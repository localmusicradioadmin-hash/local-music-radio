import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "firebase-admin/auth";

import adminApp from "../../../../lib/firebase-admin";

const SESSION_DURATION_MS = 5 * 24 * 60 * 60 * 1000;

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin");

    if (origin !== request.nextUrl.origin) {
      return NextResponse.json(
        { error: "Invalid request origin." },
        { status: 403 }
      );
    }

    const body = await request.json();

    const idToken =
      typeof body?.idToken === "string"
        ? body.idToken
        : "";

    if (!idToken) {
      return NextResponse.json(
        { error: "Authentication token required." },
        { status: 401 }
      );
    }

    const firebaseAuth = getAuth(adminApp);

    const decoded = await firebaseAuth.verifyIdToken(
      idToken,
      true
    );

    const signedInRecently =
      Date.now() / 1000 - decoded.auth_time < 300;

    if (!signedInRecently) {
      return NextResponse.json(
        { error: "Please sign in again." },
        { status: 401 }
      );
    }

    const sessionCookie =
      await firebaseAuth.createSessionCookie(idToken, {
        expiresIn: SESSION_DURATION_MS,
      });

    const response = NextResponse.json({
      success: true,
    });

    response.cookies.set("lmr_session", sessionCookie, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_DURATION_MS / 1000,
    });

    return response;
  } catch (error) {
    console.error("Session creation failed:", error);

    return NextResponse.json(
      { error: "Unable to create session." },
      { status: 401 }
    );
  }
}