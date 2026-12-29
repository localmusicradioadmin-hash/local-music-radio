import "server-only";

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  cert,
  getApp,
  getApps,
  initializeApp,
} from "firebase-admin/app";

import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

const keyPath = path.join(
  os.homedir(),
  "Documents",
  "LMR-PRIVATE",
  "service-account.json"
);

function initializeFirebaseAdmin() {
  if (getApps().length > 0) {
    return getApp();
  }

  if (!fs.existsSync(keyPath)) {
    throw new Error(
      "Firebase Admin private key not found at: " + keyPath
    );
  }

  const serviceAccount = JSON.parse(
    fs.readFileSync(keyPath, "utf8")
  );

  return initializeApp({
    credential: cert(serviceAccount),
    storageBucket:
      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  });
}

const adminApp = initializeFirebaseAdmin();

export const adminDb = getFirestore(adminApp);
export const adminStorage = getStorage(adminApp);

export default adminApp;