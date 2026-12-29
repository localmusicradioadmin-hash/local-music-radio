const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");

const { initializeApp, cert } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

const STATION_ID = "monroe-la";

const LOCK_DURATION_MS = 90000;
const HEARTBEAT_MS = 10000;
const MAX_TIMER_MS = 30000;
const RETRY_LOCK_MS = 15000;

const ownerId = crypto.randomUUID();

const keyPath = path.join(
  os.homedir(),
  "Documents",
  "LMR-PRIVATE",
  "service-account.json"
);

let db;
let playbackRef;

let songs = [];
let queue = [];

let position = 0;
let currentStartTime = 0;

let previousSongId = "";
let previousSongEndTime = null;

let timer = null;
let heartbeat = null;
let lockRetryTimer = null;

let stopped = false;
let advancing = false;
let heartbeatBusy = false;
let ownsLock = false;
let shuttingDown = false;
let starting = false;

function shuffleSongs(items, previousId = null) {
  const result = [...items];

  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));

    [result[i], result[j]] = [
      result[j],
      result[i],
    ];
  }

  if (
    previousId &&
    result.length > 1 &&
    result[0].id === previousId
  ) {
    const index = result.findIndex(
      (song) => song.id !== previousId
    );

    if (index > 0) {
      [result[0], result[index]] = [
        result[index],
        result[0],
      ];
    }
  }

  return result;
}

function makeQueue(items, previousId = null) {
  if (items.length === 0) return [];

  const result = [];
  let lastId = previousId;

  while (result.length < Math.max(8, items.length)) {
    const round = shuffleSongs(items, lastId);

    result.push(...round);

    lastId = round[round.length - 1].id;
  }

  return result;
}

function ensureUpcoming() {
  if (queue.length - position < 5) {
    const lastId = queue[queue.length - 1]?.id;

    queue.push(...makeQueue(songs, lastId));
  }
}

function formatDuration(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remaining = Math.floor(seconds % 60);

  return `${minutes}:${String(remaining).padStart(2, "0")}`;
}

async function loadLibrary() {
  const stationSnapshot = await db
    .collection("stations")
    .doc(STATION_ID)
    .get();

  if (!stationSnapshot.exists) {
    throw new Error("Monroe station not found.");
  }

  if (stationSnapshot.data().active !== true) {
    throw new Error("Monroe station is inactive.");
  }

  const [songSnapshot, artistSnapshot] = await Promise.all([
    db
      .collection("songs")
      .where("published", "==", true)
      .where("rotationEnabled", "==", true)
      .where("stationIds", "array-contains", STATION_ID)
      .get(),

    db.collection("artists").get(),
  ]);

  const artistNames = new Map();

  artistSnapshot.forEach((item) => {
    artistNames.set(
      item.id,
      item.data().name || "Unknown Artist"
    );
  });

  const validSongs = [];

  songSnapshot.forEach((item) => {
    const data = item.data();
    const duration = Number(data.duration);

    if (
      !Number.isFinite(duration) ||
      duration <= 0 ||
      duration > 86400
    ) {
      console.log(
        "Skipping invalid duration:",
        data.title || item.id
      );

      return;
    }

    validSongs.push({
      id: item.id,
      title: data.title || "Untitled Song",
      artist:
        artistNames.get(data.artistId) || "Unknown Artist",
      duration: Math.ceil(duration),
    });
  });

  return validSongs;
}

function displayQueue() {
  const current = queue[position];

  if (!current) return;

  const endTime =
    currentStartTime + current.duration * 1000;

  console.log("\n==================================");
  console.log("LOCAL MUSIC RADIO");
  console.log("MONROE RELIABLE SCHEDULER");
  console.log("==================================");

  console.log("\nNOW SCHEDULED:");
  console.log(`${current.title} - ${current.artist}`);
  console.log(`Duration: ${formatDuration(current.duration)}`);

  console.log(
    `Started: ${new Date(currentStartTime).toLocaleTimeString()}`
  );

  console.log(
    `Ends: ${new Date(endTime).toLocaleTimeString()}`
  );

  if (previousSongId && previousSongEndTime) {
    console.log("\nPREVIOUS SONG:");
    console.log(previousSongId);

    console.log(
      `Ended: ${previousSongEndTime.toLocaleTimeString()}`
    );
  }

  console.log("\nSONGS UP NEXT:");

  queue
    .slice(position + 1, position + 4)
    .forEach((song, index) => {
      console.log(
        `${index + 1}. ${song.title} - ${song.artist}`
      );
    });
}

function lockExpiry(data) {
  return data?.lockExpiresAt?.toMillis?.() || 0;
}

async function claimLock() {
  const acquired = await db.runTransaction(async (tx) => {
    const snapshot = await tx.get(playbackRef);

    const data = snapshot.exists
      ? snapshot.data()
      : {};

    const now = Date.now();

    if (
      data.lockOwner &&
      data.lockOwner !== ownerId &&
      lockExpiry(data) > now
    ) {
      return false;
    }

    tx.set(
      playbackRef,
      {
        stationId: STATION_ID,
        lockOwner: ownerId,
        lockExpiresAt: new Date(
          now + LOCK_DURATION_MS
        ),
      },
      { merge: true }
    );

    return true;
  });

  ownsLock = acquired;

  return acquired;
}

async function renewLock() {
  if (stopped || !ownsLock || heartbeatBusy) return;

  heartbeatBusy = true;

  try {
    const renewed = await db.runTransaction(async (tx) => {
      const snapshot = await tx.get(playbackRef);

      if (!snapshot.exists) return false;

      const data = snapshot.data();
      const now = Date.now();

      if (
        data.lockOwner !== ownerId ||
        lockExpiry(data) <= now
      ) {
        return false;
      }

      tx.update(playbackRef, {
        lockExpiresAt: new Date(
          now + LOCK_DURATION_MS
        ),
      });

      return true;
    });

    if (!renewed) {
      throw new Error("Scheduler lock lost.");
    }
  } finally {
    heartbeatBusy = false;
  }
}

async function savePlayback() {
  const current = queue[position];

  if (!current) {
    throw new Error("No current song.");
  }

  ensureUpcoming();

  const endTime =
    currentStartTime + current.duration * 1000;

  const nextSongIds = queue
    .slice(position + 1, position + 4)
    .map((song) => song.id);

  const saved = await db.runTransaction(async (tx) => {
    const snapshot = await tx.get(playbackRef);

    if (!snapshot.exists) return false;

    const data = snapshot.data();
    const now = Date.now();

    if (
      data.lockOwner !== ownerId ||
      lockExpiry(data) <= now
    ) {
      return false;
    }

    tx.update(playbackRef, {
      stationId: STATION_ID,
      status: "testing",

      currentSongId: current.id,
      currentStartTime: new Date(currentStartTime),
      currentEndTime: new Date(endTime),

      previousSongId,
      previousSongEndTime,

      nextSongIds,
      updatedAt: new Date(),

      lockExpiresAt: new Date(
        now + LOCK_DURATION_MS
      ),
    });

    return true;
  });

  if (!saved) {
    throw new Error(
      "Playback write rejected: scheduler lock lost."
    );
  }

  console.log("\nFirebase playback schedule saved.");
}

async function recoverSchedule() {
  const snapshot = await playbackRef.get();

  if (!snapshot.exists) return false;

  const data = snapshot.data();

  const current = songs.find(
    (song) => song.id === data.currentSongId
  );

  const startMs =
    data.currentStartTime?.toMillis?.() || 0;

  const endMs =
    data.currentEndTime?.toMillis?.() || 0;

  if (
    !current ||
    startMs <= 0 ||
    endMs <= startMs ||
    Math.abs(
      endMs - startMs - current.duration * 1000
    ) > 1000
  ) {
    return false;
  }

  const nextIds = Array.isArray(data.nextSongIds)
    ? data.nextSongIds
    : [];

  const upcoming = nextIds
    .map((id) =>
      songs.find((song) => song.id === id)
    )
    .filter(Boolean);

  queue = [current, ...upcoming];

  position = 0;
  currentStartTime = startMs;

  previousSongId =
    typeof data.previousSongId === "string"
      ? data.previousSongId
      : "";

  const savedPreviousEnd =
    data.previousSongEndTime?.toMillis?.();

  previousSongEndTime =
    Number.isFinite(savedPreviousEnd)
      ? new Date(savedPreviousEnd)
      : null;

  ensureUpcoming();

  let recoveredCount = 0;

  while (
    queue[position] &&
    Date.now() >=
      currentStartTime +
        queue[position].duration * 1000
  ) {
    const finishedSong = queue[position];

    const finishedEndTime =
      currentStartTime +
      finishedSong.duration * 1000;

    previousSongId = finishedSong.id;

    previousSongEndTime =
      new Date(finishedEndTime);

    currentStartTime = finishedEndTime;

    position++;

    ensureUpcoming();

    recoveredCount++;

    if (recoveredCount > 100000) {
      throw new Error(
        "Recovery exceeded safety limit."
      );
    }
  }

  if (!queue[position]) return false;

  console.log(
    `Recovered schedule; advanced ${recoveredCount} elapsed song(s).`
  );

  return true;
}

function scheduleNext() {
  if (stopped || !ownsLock) return;

  if (timer) {
    clearTimeout(timer);
    timer = null;
  }

  const current = queue[position];

  if (!current) return;

  const endTime =
    currentStartTime + current.duration * 1000;

  const delay = Math.min(
    MAX_TIMER_MS,
    Math.max(0, endTime - Date.now())
  );

  timer = setTimeout(() => {
    void checkSchedule().catch(failScheduler);
  }, delay);
}

async function checkSchedule() {
  if (stopped || advancing || !ownsLock) return;

  advancing = true;

  try {
    let changed = false;

    while (
      queue[position] &&
      Date.now() >=
        currentStartTime +
          queue[position].duration * 1000
    ) {
      const finishedSong = queue[position];

      const finishedEndTime =
        currentStartTime +
        finishedSong.duration * 1000;

      previousSongId = finishedSong.id;

      previousSongEndTime =
        new Date(finishedEndTime);

      currentStartTime = finishedEndTime;

      position++;

      ensureUpcoming();

      changed = true;
    }

    if (!queue[position]) {
      throw new Error("No next song available.");
    }

    if (changed) {
      displayQueue();

      await savePlayback();
    }

    scheduleNext();
  } finally {
    advancing = false;
  }
}

async function releaseLock() {
  if (!ownsLock || !playbackRef) return;

  try {
    await db.runTransaction(async (tx) => {
      const snapshot = await tx.get(playbackRef);

      if (
        snapshot.exists &&
        snapshot.data().lockOwner === ownerId
      ) {
        tx.update(playbackRef, {
          lockOwner: null,
          lockExpiresAt: new Date(0),
        });
      }
    });
  } catch (error) {
    console.error(
      "Unable to release lock:",
      error.message
    );
  }

  ownsLock = false;
}

async function stopScheduler(exitCode = 0) {
  if (shuttingDown) return;

  shuttingDown = true;
  stopped = true;

  if (timer) {
    clearTimeout(timer);
    timer = null;
  }

  if (heartbeat) {
    clearInterval(heartbeat);
    heartbeat = null;
  }

  if (lockRetryTimer) {
    clearTimeout(lockRetryTimer);
    lockRetryTimer = null;
  }

  console.log("\nStopping Monroe scheduler...");

  const shutdownTimeout = setTimeout(() => {
    console.error("Shutdown timed out.");
    process.exit(1);
  }, 10000);

  shutdownTimeout.unref();

  await releaseLock();

  clearTimeout(shutdownTimeout);

  console.log("Scheduler stopped.");

  process.exit(exitCode);
}

function failScheduler(error) {
  if (shuttingDown) return;

  console.error("\nSCHEDULER ERROR:");
  console.error(error);

  void stopScheduler(1);
}

function startHeartbeat() {
  if (heartbeat) clearInterval(heartbeat);

  heartbeat = setInterval(() => {
    if (stopped || heartbeatBusy) return;

    void renewLock().catch(failScheduler);
  }, HEARTBEAT_MS);
}

async function startRotation() {
  if (stopped || starting || ownsLock) return;

  starting = true;

  try {
    const acquired = await claimLock();

    if (!acquired) {
      console.log(
        "Another scheduler owns Monroe. Waiting for lock..."
      );

      lockRetryTimer = setTimeout(() => {
        void startRotation().catch(failScheduler);
      }, RETRY_LOCK_MS);

      return;
    }

    console.log("\nMonroe scheduler lock acquired.");

    const recovered = await recoverSchedule();

    if (!recovered) {
      queue = makeQueue(songs);

      position = 0;
      currentStartTime = Date.now();

      previousSongId = "";
      previousSongEndTime = null;

      console.log(
        "\nStarting a new rotation schedule."
      );
    }

    ensureUpcoming();

    displayQueue();

    await savePlayback();

    startHeartbeat();
    scheduleNext();

    console.log("\nAutomatic scheduling is running.");
    console.log("Press Ctrl + C to stop.");
  } finally {
    starting = false;
  }
}

async function main() {
  if (!fs.existsSync(keyPath)) {
    throw new Error(
      "Private key not found at: " + keyPath
    );
  }

  const serviceAccount = JSON.parse(
    fs.readFileSync(keyPath, "utf8")
  );

  initializeApp({
    credential: cert(serviceAccount),
  });

  db = getFirestore();

  playbackRef = db
    .collection("stationPlayback")
    .doc(STATION_ID);

  songs = await loadLibrary();

  console.log(
    `Loaded ${songs.length} approved Monroe song(s).`
  );

  if (songs.length === 0) {
    console.log(
      "No approved songs with valid durations."
    );

    return;
  }

  process.on("SIGINT", () => {
    void stopScheduler(0);
  });

  process.on("SIGTERM", () => {
    void stopScheduler(0);
  });

  process.on("uncaughtException", failScheduler);
  process.on("unhandledRejection", failScheduler);

  await startRotation();
}

main().catch(failScheduler);