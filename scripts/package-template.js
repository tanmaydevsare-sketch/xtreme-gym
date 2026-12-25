#!/usr/bin/env node
// Creates a clean CodeCanyon-ready distributable zip archive in dist/
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const distDir = path.join(root, "dist");
const staging = path.join(distDir, "stage");
const outZip = path.join(distDir, "xtreme-whitelabel-saas-codecanyon.zip");

if (fs.existsSync(distDir)) fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(path.join(staging, "app"), { recursive: true });
fs.mkdirSync(path.join(staging, "documentation"), { recursive: true });

const copyList = [
  "package.json",
  "server.js",
  "white-label.config.json",
  ".env.example",
  ".gitignore",
  "Dockerfile",
  ".dockerignore",
  "docker-compose.yml",
  "render.yaml",
  "firebase.json",
  "firestore.rules",
  "firestore.indexes.json",
  ".firebaserc",
  "README.md",
  "backend",
  "public",
  "functions",
  "scripts",
];

for (const item of copyList) {
  const src = path.join(root, item);
  if (!fs.existsSync(src)) continue;
  fs.cpSync(src, path.join(staging, "app", item), {
    recursive: true,
    filter: (p) => !p.includes("node_modules") && !p.endsWith(".sqlite") && !p.endsWith(".sqlite-wal") && !p.endsWith(".sqlite-shm"),
  });
}

const docsSrc = path.join(root, "docs");
if (fs.existsSync(docsSrc)) {
  fs.cpSync(docsSrc, path.join(staging, "documentation"), { recursive: true });
}

if (process.platform === "win32") {
  execFileSync("powershell", [
    "-NoProfile",
    "-Command",
    `Compress-Archive -Path '${staging}\\*' -DestinationPath '${outZip}' -Force`,
  ]);
} else {
  execFileSync("zip", ["-r", outZip, "."], { cwd: staging });
}

fs.rmSync(staging, { recursive: true, force: true });
const sizeKb = Math.round(fs.statSync(outZip).size / 1024);
console.log(`Built CodeCanyon package: ${outZip} (${sizeKb} KB)`);
