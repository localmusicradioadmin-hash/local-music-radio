// LOCAL MUSIC RADIO
// One-time administrator role setup

const fs = require("node:fs");
const path = require("node:path");

const { initializeApp, cert } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");

// Private credentials stay OUTSIDE the website folder.
const keyPath = path.join(
  process.env.USERPROFILE,
  "Documents",
  "LMR-PRIVATE",
  "service-account.json"
);

async function main() {
  // Check that the private key exists.
  if (!fs.existsSync(keyPath)) {
    throw new Error(
      "Private key not found at: " + keyPath
    );
  }

  // Load the private key.
  const serviceAccount = JSON.parse(
    fs.readFileSync(keyPath, "utf8")
  );

  // Connect to Firebase using trusted credentials.
  initializeApp({
    credential: cert(serviceAccount),
  });

  // Require the target account email.
  const email = process.argv[2];

  if (!email) {
    throw new Error(
      "Enter the Firebase account email as an argument."
    );
  }

  const auth = getAuth();

  // Find the existing Firebase user.
  const user = await auth.getUserByEmail(email);

  // Preserve any existing custom claims.
  const existingClaims = user.customClaims || {};

  // Assign administrator permission.
  await auth.setCustomUserClaims(user.uid, {
    ...existingClaims,
    admin: true,
  });

  // Read the account again to verify.
  const updatedUser = await auth.getUser(user.uid);

  if (updatedUser.customClaims?.admin !== true) {
    throw new Error("Admin verification failed.");
  }

  console.log("SUCCESS!");
  console.log("Administrator role assigned.");
  console.log("Account:", updatedUser.email);
  console.log("Admin:", updatedUser.customClaims.admin);
}

main().catch((error) => {
  console.error("Admin setup failed:", error.message);
  process.exitCode = 1;
});