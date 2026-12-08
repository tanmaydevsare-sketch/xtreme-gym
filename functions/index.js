// Firebase Cloud Functions v2 Adapter exporting /api/** HTTP endpoint and scheduled jobs
// Run `npm run predeploy` (or firebase deploy) to sync ../backend into ./backend before cloud upload.
const path = require("path");
if (!process.env.XTREME_DB_PATH) {
  process.env.XTREME_DB_PATH = process.env.FUNCTIONS_EMULATOR
    ? path.join(__dirname, "..", "data", "xtreme.sqlite")
    : "/tmp/xtreme.sqlite";
}

const { onRequest } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const backendBase = (() => {
  try {
    return require.resolve("./backend/router") ? "./backend" : "../backend";
  } catch {
    return "../backend";
  }
})();

const { seedDatabase } = require(`${backendBase}/seed`);
const { createApiRouter } = require(`${backendBase}/router`);
const { runScheduledJobs } = require(`${backendBase}/scheduler`);

seedDatabase(false);
const routeApi = createApiRouter();

exports.api = onRequest({ region: "us-central1", cors: true }, (req, res) => {
  return routeApi(req, res);
});

exports.scheduledLifecycle = onSchedule("every 60 minutes", async () => {
  seedDatabase(false);
  const summary = runScheduledJobs();
  console.log("XTREME scheduled lifecycle summary:", summary);
});
