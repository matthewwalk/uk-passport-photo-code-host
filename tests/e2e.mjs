#!/usr/bin/env node
/**
 * End-to-end local test: generates an RSA key pair, starts the dev server,
 * uploads a JPEG, then retrieves it with a self-signed HMPO-style JWS token.
 */
import { CompactSign, exportSPKI, generateKeyPair } from "jose";
import { readFileSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const UPLOAD_SECRET = "e2e-test-secret";
const PORT = 8787;
const BASE = `http://localhost:${PORT}`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let server;

try {
  // ── 1. Generate RSA key pair ──────────────────────────────────────────
  console.log("1. Generating RSA key pair…");
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const pem = await exportSPKI(publicKey);
  console.log("   ✓ Key pair generated\n");

  // ── 2. Write .dev.vars ────────────────────────────────────────────────
  console.log("2. Writing .dev.vars…");
  const pemOneLine = pem.replace(/\n/g, "\\n");
  writeFileSync(
    resolve(ROOT, ".dev.vars"),
    `UPLOAD_SECRET=${UPLOAD_SECRET}\nHMPO_PUBLIC_KEY_PEM="${pemOneLine}"\n`,
  );
  console.log("   ✓ .dev.vars written\n");

  // ── 3. Start wrangler dev ─────────────────────────────────────────────
  console.log("3. Starting local dev server…");
  server = spawn("npx", ["wrangler", "dev", "--port", String(PORT)], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
  });

  let serverLog = "";
  server.stdout.on("data", (d) => {
    serverLog += d.toString();
  });
  server.stderr.on("data", (d) => {
    serverLog += d.toString();
  });

  await new Promise((ok, fail) => {
    const timeout = setTimeout(
      () => fail(new Error("Server start timeout (30 s)")),
      30_000,
    );
    function check(chunk) {
      if (/ready on|localhost/i.test(chunk.toString())) {
        clearTimeout(timeout);
        ok();
      }
    }
    server.stdout.on("data", check);
    server.stderr.on("data", check);
  });
  await sleep(1500);
  console.log("   ✓ Server ready\n");

  // ── 4. Upload test photo ──────────────────────────────────────────────
  console.log("4. Uploading test photo…");
  const photoBytes = readFileSync(resolve(ROOT, "fixtures/passport-test.jpg"));
  console.log(`   File size: ${photoBytes.length} bytes`);

  const form = new FormData();
  form.append(
    "photo",
    new File([photoBytes], "passport-test.jpg", { type: "image/jpeg" }),
  );

  const uploadRes = await fetch(`${BASE}/__upload`, {
    method: "POST",
    headers: { Authorization: `Bearer ${UPLOAD_SECRET}` },
    body: form,
  });
  if (!uploadRes.ok) {
    throw new Error(
      `Upload failed: ${uploadRes.status} ${await uploadRes.text()}`,
    );
  }

  const { code, url: photoUrl } = await uploadRes.json();
  console.log(`   ✓ code=${code}  url=${photoUrl}\n`);

  // ── 5. Unauthenticated GET → 401 ─────────────────────────────────────
  console.log("5. GET without token → expect 401…");
  const noAuth = await fetch(photoUrl);
  if (noAuth.status !== 401) {
    throw new Error(`Expected 401, got ${noAuth.status}`);
  }
  console.log("   ✓ 401 (correct)\n");

  // ── 6. Authenticated GET with self-signed JWS ─────────────────────────
  console.log("6. GET with valid HMPO-style JWS…");
  const canonicalSub = `https://localhost/${code}`;
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = JSON.stringify({
    iss: "HMPO",
    sub: canonicalSub,
    iat: nowSec - 60,
    exp: nowSec + 300,
  });

  const jws = await new CompactSign(new TextEncoder().encode(payload))
    .setProtectedHeader({ alg: "RS256" })
    .sign(privateKey);

  const photoRes = await fetch(photoUrl, {
    headers: { Authorization: `Bearer ${jws}` },
  });
  if (!photoRes.ok) {
    throw new Error(`Photo GET failed: ${photoRes.status}`);
  }

  const ct = photoRes.headers.get("content-type");
  const body = new Uint8Array(await photoRes.arrayBuffer());
  console.log(`   Content-Type: ${ct}`);
  console.log(`   Body size:    ${body.length} bytes`);

  if (ct !== "image/jpeg") throw new Error(`Bad content-type: ${ct}`);
  if (body.length !== photoBytes.length) {
    throw new Error(
      `Size mismatch: uploaded ${photoBytes.length}, received ${body.length}`,
    );
  }
  if (body[0] !== 0xff || body[1] !== 0xd8) {
    throw new Error("Response does not start with JPEG SOI marker");
  }
  console.log("   ✓ Photo retrieved and verified\n");

  // ── 7. Expired token → 401 ───────────────────────────────────────────
  console.log("7. GET with expired JWS → expect 401…");
  const expPayload = JSON.stringify({
    iss: "HMPO",
    sub: canonicalSub,
    iat: nowSec - 600,
    exp: nowSec - 300,
  });
  const expJws = await new CompactSign(new TextEncoder().encode(expPayload))
    .setProtectedHeader({ alg: "RS256" })
    .sign(privateKey);

  const expRes = await fetch(photoUrl, {
    headers: { Authorization: `Bearer ${expJws}` },
  });
  if (expRes.status !== 401) {
    throw new Error(`Expected 401 for expired token, got ${expRes.status}`);
  }
  console.log("   ✓ 401 (correct)\n");

  // ── 8. Wrong sub → 401 ───────────────────────────────────────────────
  console.log("8. GET with wrong sub claim → expect 401…");
  const badSubPayload = JSON.stringify({
    iss: "HMPO",
    sub: "https://localhost/WRONG",
    iat: nowSec - 60,
    exp: nowSec + 300,
  });
  const badSubJws = await new CompactSign(
    new TextEncoder().encode(badSubPayload),
  )
    .setProtectedHeader({ alg: "RS256" })
    .sign(privateKey);

  const badSubRes = await fetch(photoUrl, {
    headers: { Authorization: `Bearer ${badSubJws}` },
  });
  if (badSubRes.status !== 401) {
    throw new Error(`Expected 401 for wrong sub, got ${badSubRes.status}`);
  }
  console.log("   ✓ 401 (correct)\n");

  // ── Done ──────────────────────────────────────────────────────────────
  console.log("═══ All tests passed ═══");
} catch (err) {
  console.error(`\n✗ FAILED: ${err.message}`);
  process.exitCode = 1;
} finally {
  if (server) {
    server.kill("SIGTERM");
    await sleep(500);
  }
}
