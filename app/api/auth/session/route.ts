import { NextRequest, NextResponse } from "next/server";
import { getAuth } from "firebase-admin/auth";

import adminApp from "../../../../lib/firebase-admin";

const SESSION_DURATION_MS = 5 * 24 * 60 * 60 * 1000;

// APPROVED WEBSITE ORIGINS

const PRODUCTION_ORIGINS = [
  "https://localmusicradio.online",
  "https://www.localmusicradio.online",
];

const DEVELOPMENT_ORIGINS = [
  "http://localhost:3000",
  "http://localhost:3001",
  "http://127.0.0.1:3000",
  "http://127.0.0.1:3001",
];

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) {
    return false;
  }

  if (PRODUCTION_ORIGINS.includes(origin)) {
    return true;
  }

  if (
    process.env.NODE_ENV !== "production" &&
    DEVELOPMENT_ORIGINS.includes(origin)
  ) {
    return true;
  }

  return false;
}

function errorResponse(status: number, message: string) {
  return NextResponse.json(
    { error: message },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

export async function POST(request: NextRequest) {
  try {
    // VERIFY REQUEST ORIGIN

    const origin = request.headers.get("origin");

    if (!isAllowedOrigin(origin)) {
      return errorResponse(
        403,
        "Invalid request origin."
      );
    }

    // READ FIREBASE TOKEN

    const body = await request.json();

    const idToken =
      typeof body?.idToken === "string"
        ? body.idToken
        : "";

    if (!idToken) {
      return errorResponse(
        401,
        "Authentication token required."
      );
    }

    // VERIFY FIREBASE ACCOUNT

    const firebaseAuth = getAuth(adminApp);

    const decoded = await firebaseAuth.verifyIdToken(
      idToken,
      true
    );

    // REQUIRE RECENT SIGN-IN

    const secondsSinceLogin =
      Date.now() / 1000 - decoded.auth_time;

    if (
      secondsSinceLogin < 0 ||
      secondsSinceLogin >= 300
    ) {
      return errorResponse(
        401,
        "Please sign out and sign in again."
      );
    }

    // CREATE SECURE SESSION

    const sessionCookie =
      await firebaseAuth.createSessionCookie(idToken, {
        expiresIn: SESSION_DURATION_MS,
      });

    const response = NextResponse.json({
      success: true,
    });

    response.cookies.set(
      "lmr_session",
      sessionCookie,
      {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: SESSION_DURATION_MS / 1000,
      }
    );

    return response;

  } catch (error) {
    console.error(
      "Session creation failed:",
      error
    );

    return errorResponse(
      401,
      "Unable to create website session."
    );
  }
}