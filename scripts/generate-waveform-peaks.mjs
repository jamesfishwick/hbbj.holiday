// Generate waveform peak data for every local audio file, so the player can draw
// a waveform without downloading and decoding the audio in the browser.
//
// Run locally, commit the output. This is deliberately NOT part of the Netlify
// build: it needs ffmpeg, which the build image is not guaranteed to carry, and
// peaks change only when the audio does.
//
//   node scripts/generate-waveform-peaks.mjs          # every year
//   node scripts/generate-waveform-peaks.mjs 2006     # one year
//
// Writes content/mixes/<year>/peaks.json, keyed by audio file basename.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

// 500 points renders at roughly one to two per pixel on a waveform a few hundred
// pixels wide, and costs ~14 KB gzipped for a whole year. wavesurfer's own
// exportPeaks default of 8000 points at a precision of 10_000 is sized for a
// full-width editor view and spends about six characters per point to describe an
// amplitude the eye resolves to two.
const POINTS_PER_TRACK = 500;

// Peak extraction only needs the amplitude envelope, so decoding to 8 kHz mono
// throws away data nothing downstream can see.
const SAMPLE_RATE = 8000;

const AUDIO_PATTERN = /\.(mp3|m4a)$/i;
const MIXES_DIR = 'content/mixes';
const PUBLIC_DIR = 'public';

function decodeToMono(file) {
  const raw = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(SAMPLE_RATE), '-f', 's16le', '-'],
    { maxBuffer: 1024 * 1024 * 512 }
  );
  return new Int16Array(raw.buffer, raw.byteOffset, Math.floor(raw.length / 2));
}

function toPeaks(samples, count) {
  const bucketSize = Math.floor(samples.length / count);
  if (bucketSize < 1) return [];

  const peaks = new Array(count);
  for (let i = 0; i < count; i++) {
    let max = 0;
    const start = i * bucketSize;
    const end = start + bucketSize;
    for (let j = start; j < end; j++) {
      const amplitude = Math.abs(samples[j]);
      if (amplitude > max) max = amplitude;
    }
    // Quantised to 0..100. Integers keep the JSON small and the resolution is
    // well past what a waveform of this height can show.
    peaks[i] = Math.round((max / 32768) * 100);
  }
  return peaks;
}

function yearsToProcess(requested) {
  if (requested) return [requested];
  return fs
    .readdirSync(MIXES_DIR)
    .filter((entry) => entry.startsWith('.') === false)
    .filter((entry) => fs.statSync(path.join(MIXES_DIR, entry)).isDirectory())
    .sort();
}

const requestedYear = process.argv[2];
let totalTracks = 0;
let totalBytes = 0;

for (const year of yearsToProcess(requestedYear)) {
  const audioDir = path.join(PUBLIC_DIR, year);
  if (fs.existsSync(audioDir) === false) continue;

  const files = fs
    .readdirSync(audioDir)
    .filter((f) => AUDIO_PATTERN.test(f))
    .sort();
  if (files.length === 0) continue;

  const peaks = {};
  for (const file of files) {
    const samples = decodeToMono(path.join(audioDir, file));
    peaks[file] = toPeaks(samples, POINTS_PER_TRACK);
    totalTracks++;
  }

  const outPath = path.join(MIXES_DIR, year, 'peaks.json');
  const json = JSON.stringify(peaks);
  fs.writeFileSync(outPath, json);
  totalBytes += json.length;
  console.log(
    `${year}: ${files.length} tracks -> ${outPath} (${(json.length / 1024).toFixed(1)} KB)`
  );
}

console.log(`\n${totalTracks} tracks, ${(totalBytes / 1024).toFixed(1)} KB of peak data`);
