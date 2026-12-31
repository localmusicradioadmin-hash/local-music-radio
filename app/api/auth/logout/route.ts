import { NextRequest, NextResponse } from "next/server";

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

// CLEAR WEBSITE SESSION

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");

  // REJECT UNAPPROVED REQUEST ORIGINS

  if (!isAllowedOrigin(origin)) {
    return errorResponse(
      403,
      "Invalid request origin."
    );
  }

  // CLEAR THE SECURE SESSION COOKIE

  const response = NextResponse.json({
    success: true,
  });

  response.cookies.set("lmr_session", "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });

  response.headers.set("Cache-Control", "no-store");

  return response;
}