import "server-only";

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  applicationDefault,
  cert,
  getApp,
  getApps,
  initializeApp,
} from "firebase-admin/app";

import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { getDatabaseWithUrl } from "firebase-admin/database";

const DATABASE_URL =
  process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL?.trim();

function initializeFirebaseAdmin() {
  if (getApps().length > 0) {
    return getApp();
  }

  const localKeyPath = path.join(
    os.homedir(),
    "Documents",
    "LMR-PRIVATE",
    "service-account.json"
  );

  const credential =
    process.env.GOOGLE_APPLICATION_CREDENTIALS
      ? applicationDefault()
      : fs.existsSync(localKeyPath)
        ? cert(localKeyPath)
        : applicationDefault();

  const storageBucket =
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;

  if (!storageBucket) {
    throw new Error(
      "Firebase Storage bucket is not configured."
    );
  }

  if (!DATABASE_URL) {
    throw new Error(
      "Firebase Realtime Database URL is not configured."
    );
  }

  return initializeApp({
    credential,
    storageBucket,
    databaseURL: DATABASE_URL,
  });
}

const adminApp = initializeFirebaseAdmin();

// EXISTING SERVICES
export const adminDb = getFirestore(adminApp);
export const adminStorage = getStorage(adminApp);

// REALTIME DATABASE
export const adminRealtimeDb = getDatabaseWithUrl(
  DATABASE_URL!,
  adminApp
);

export default adminApp;