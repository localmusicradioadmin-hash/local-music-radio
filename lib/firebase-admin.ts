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

  return initializeApp({
    credential,
    storageBucket,
  });
}

const adminApp = initializeFirebaseAdmin();

export const adminDb = getFirestore(adminApp);

export const adminStorage = getStorage(adminApp);

export default adminApp;