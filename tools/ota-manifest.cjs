/**
 * Generate an update manifest for the separate internal OTA channel.
 * Commit must be the immutable source commit containing these exact HTML bytes.
 * Publish the resulting JSON as ota/manifest.json on codex/ota-test only.
 */
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const assert = require('node:assert/strict');

const runtime = 'ios-web-v1';
const channel = 'internal-test';
const sourcePath = path.resolve(__dirname, '../ios/DrehleiterSim/Game/DrehleiterGame.html');
function manifestFor(sequence, commit, html) {
  assert.ok(Number.isInteger(sequence) && sequence > 0 && sequence < 1_000_000_000, 'invalid release sequence');
  assert.match(commit, /^[a-f0-9]{40}$/);
  assert.ok(Buffer.isBuffer(html) && html.length >= 16_384 && html.length <= 10_000_000, 'invalid game size');
  const text = html.toString('utf8');
  assert.ok(text.includes('DLSim-OTA-Runtime: '+runtime), 'wrong native runtime');
  assert.ok(text.includes("connect-src 'none'"), 'missing network CSP');
  assert.ok(!/<script[^>]+(?:src=|type="module"|type="importmap")/i.test(text), 'external script or module');
  return {schema:1,runtime,channel,sequence,commit,sha256:crypto.createHash('sha256').update(html).digest('hex'),bytes:html.length};
}
if (require.main === module) {
  try {
    const [seq, commit] = process.argv.slice(2);
    console.log(JSON.stringify(manifestFor(Number(seq), commit, fs.readFileSync(sourcePath)),null,2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
module.exports = {manifestFor, sourcePath};
