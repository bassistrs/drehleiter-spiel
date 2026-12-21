const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('prototypes/shared/engine-audio.js', 'utf8');
const sandbox = {window: {}};
vm.runInNewContext(source, sandbox);
const samples = sandbox.window.DLSimEngineSamples;
const bundle = fs.readFileSync('ios/DrehleiterSim/Game/DrehleiterGame.html', 'utf8');
assert.equal(samples.sampleRate, 16000);
assert.ok(bundle.includes(source), 'sample bytes must be embedded offline');
for (const [name, min, max] of [['idle', 4, 5], ['start', 1, 2]]) {
  const b = Buffer.from(samples[name], 'base64');
  const n = b.length / 2;
  assert.ok(n / samples.sampleRate >= min && n / samples.sampleRate <= max);
  let squares = 0, peak = 0;
  for (let i = 0; i < n; i++) {
    const s = b.readInt16LE(i * 2) / 32768;
    squares += s*s; peak = Math.max(peak, Math.abs(s));
  }
  const rms = Math.sqrt(squares/n);
  assert.ok(rms > .08 && rms < .3 && peak < .99, name + ': audible and unclipped');
  assert.ok(Math.abs(b.readInt16LE(0)-b.readInt16LE(b.length-2))/32768 < .08, name + ': no digital seam click');
  console.log(name, 'duration', (n/samples.sampleRate).toFixed(2), 's, RMS', rms.toFixed(3));
}
assert.ok(!fs.readFileSync('prototypes/3d-spike/index.html','utf8').includes('createOscillator'), 'engine sound is recorded, not synthesized');
console.log('Offline diesel samples and export: OK');
