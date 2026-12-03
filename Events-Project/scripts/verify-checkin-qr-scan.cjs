// iPhone Safari has no BarcodeDetector: the door check-in camera must decode QR codes in JavaScript there.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const crypto = require("node:crypto");
const QRCode = require("qrcode");

const page = fs.readFileSync("app/(private)/myEvents/[id]/checkin/page.tsx", "utf8");

// The camera no longer depends on BarcodeDetector; only on getUserMedia.
const start = page.slice(page.indexOf("async function startCamera"), page.indexOf("async function startCamera") + 1200);
assert.ok(!/BarcodeDetector/.test(start), "starting the camera must not require BarcodeDetector");
assert.ok(/getUserMedia/.test(start), "the camera still needs getUserMedia");
// Native detector when present, jsQR loaded on demand otherwise.
assert.ok(/import\("jsqr"\)/.test(page), "jsQR is loaded on demand as the fallback decoder");
assert.ok(/BarcodeDetector/.test(page), "the native detector is still preferred where it exists");
assert.ok(/getImageData/.test(page) && /drawImage\(video/.test(page), "video frames are drawn to a canvas for jsQR");

// jsQR decodes a real check-in token (base64url claims + HMAC) rendered the way CheckInPass draws it.
const jsQR = require("jsqr");
const claims = Buffer.from(JSON.stringify({ e: crypto.randomUUID(), u: crypto.randomUUID(), p: crypto.randomUUID(), x: Date.now() + 300000, n: crypto.randomBytes(12).toString("hex") })).toString("base64url");
const token = `${claims}.${crypto.createHmac("sha256", "fixture").update(claims).digest("base64url")}`;
const qr = QRCode.create(token, { errorCorrectionLevel: "M" });
const scale = 4, margin = 2, cells = qr.modules.size + margin * 2, size = cells * scale;
const rgba = new Uint8ClampedArray(size * size * 4).fill(255);
for (let y = 0; y < qr.modules.size; y++) for (let x = 0; x < qr.modules.size; x++) {
  if (!qr.modules.get(y, x)) continue;
  for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
    const i = (((y + margin) * scale + dy) * size + (x + margin) * scale + dx) * 4;
    rgba[i] = rgba[i + 1] = rgba[i + 2] = 0;
  }
}
assert.equal(jsQR(rgba, size, size, { inversionAttempts: "dontInvert" })?.data, token, "jsQR reads the check-in token");

console.log("PASS check-in QR: camera opens without BarcodeDetector and jsQR reads real check-in tokens (iPhone Safari).");
