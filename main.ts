// Fastest Bulk IBAN Checksum Validator — make.fun bounty entry.
// Node.js standard library only, no network.
//
// I/O (per bounty brief): read one candidate IBAN per line from
// /input/<id>.in and write '<CC> VALID' / '<CC> INVALID'
// ('XX INVALID' if fewer than 2 leading ASCII letters) per line to
// /output/<id>.out. MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR override the
// directories when set. If no input file is found there, fall back to
// stdin -> stdout (the public sample checker uses that form), and
// explicit argv paths (node main.ts in.txt out.txt) also work.
// Entrypoint per make.fun requirements: root main.ts, run as
// `node /bot/main.ts` on Node 22 (type stripping; this file uses
// only erasable/plain JS syntax, standard library only).
//
// Rules: strip spaces, uppercase; valid iff length 15..34, matches
// /^[A-Z]{2}\d{2}[A-Z0-9]+$/, and the ISO 13616 mod-97 check
// (first 4 chars moved to the end, A-Z -> 10-35) is congruent to 1.
//
// Speed design: one pass over the raw input bytes, lookup tables, no
// per-line string allocation. The mod-97 remainder of the body
// (chars 5..end) is accumulated in chunks of up to 13 decimal digits
// (letters expand to 2 digits), so the expensive % 97 runs only a few
// times per IBAN instead of once per digit; chunk arithmetic stays
// exact because rem * 10^13 + chunk < 2^53. The first 4 chars always
// expand to exactly 6 digits, so they are folded in at the end with
// (rem * 10^6 + first6) % 97 instead of being stored/re-scanned.
// Output is written byte-by-byte into a preallocated Buffer.

import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

// Byte -> value: digit 0-9, letter 10-35 (both cases),
// space -2, newline -3, CR -4, anything else -1.
const VAL = new Int16Array(256).fill(-1);
for (let i = 0; i < 10; i++) VAL[48 + i] = i;
for (let i = 0; i < 26; i++) {
  VAL[65 + i] = 10 + i;
  VAL[97 + i] = 10 + i;
}
VAL[32] = -2;
VAL[10] = -3;
VAL[13] = -4;
// Decimal expansion per byte: digits multiply chunk by 10 (1 digit),
// letters by 100 (2 digits).
const MUL = new Uint8Array(256);
const LEN = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  if (VAL[i] >= 0 && VAL[i] < 10) { MUL[i] = 10; LEN[i] = 1; }
  else if (VAL[i] >= 10) { MUL[i] = 100; LEN[i] = 2; }
}
const POW10 = [1, 10, 100, 1000, 10000, 100000, 1000000, 10000000,
  100000000, 1000000000, 10000000000, 100000000000, 1000000000000,
  10000000000000];

function solve(buf) {
  const data = new Uint8Array(buf.buffer, buf.byteOffset, buf.length);
  const n = data.length;
  let cap = n + 16;
  let out = Buffer.allocUnsafe(cap);
  let o = 0;

  // Per-line state.
  let pos = 0;        // index within stripped/uppercased candidate
  let cc0 = 88;       // 'X'
  let cc1 = 88;
  let ok = true;      // format still possibly valid
  let first6 = 0;     // numeric expansion of first 4 chars (6 digits)
  let chunk = 0;      // pending decimal chunk of the body
  let chunkLen = 0;   // digits in chunk
  let rem = 0;        // mod-97 remainder of flushed body chunks
  let lineStart = 0;

  for (let i = 0; i <= n; i++) {
    const b = i < n ? data[i] : 10; // virtual newline at EOF
    const v = VAL[b];
    if (v >= 0) {
      if (!ok) continue; // already invalid: just scan to end of line
      if (pos >= 4) {
        if (pos < 34) {
          chunk = chunk * MUL[b] + v;
          chunkLen += LEN[b];
          if (chunkLen >= 12) {
            rem = (rem * POW10[chunkLen] + chunk) % 97;
            chunk = 0;
            chunkLen = 0;
          }
        } else ok = false; // length > 34
      } else if (pos === 0) {
        if (v >= 10) { cc0 = b >= 97 ? b - 32 : b; first6 = v; }
        else ok = false;
      } else if (pos === 1) {
        if (v >= 10) { cc1 = b >= 97 ? b - 32 : b; first6 = first6 * 100 + v; }
        else { cc0 = 88; ok = false; } // fewer than 2 leading letters -> XX
      } else { // check digits, pos 2..3
        if (v < 10) first6 = first6 * 10 + v;
        else ok = false;
      }
      pos++;
    } else if (v === -3) { // newline / EOF
      if (i === n && lineStart === n) break; // trailing newline / empty input
      if (pos < 2) { cc0 = 88; cc1 = 88; } // fewer than 2 leading letters
      let valid = false;
      if (ok && pos >= 15) {
        if (chunkLen > 0) rem = (rem * POW10[chunkLen] + chunk) % 97;
        valid = (rem * 1000000 + first6) % 97 === 1;
      }
      if (o + 11 > cap) {
        const bigger = Buffer.allocUnsafe(cap * 2);
        out.copy(bigger, 0, 0, o);
        out = bigger;
        cap *= 2;
      }
      out[o++] = cc0;
      out[o++] = cc1;
      out[o++] = 32; // ' '
      if (valid) {
        out[o++] = 86; out[o++] = 65; out[o++] = 76;
        out[o++] = 73; out[o++] = 68; out[o++] = 10; // VALID\n
      } else {
        out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
        out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10; // INVALID\n
      }
      pos = 0; cc0 = 88; cc1 = 88; ok = true;
      first6 = 0; chunk = 0; chunkLen = 0; rem = 0; lineStart = i + 1;
    } else if (v === -2) { // space: stripped
      continue;
    } else if (v === -4 && (i + 1 >= n || data[i + 1] === 10)) { // CRLF
      continue;
    } else { // invalid character
      if (pos < 2) { cc0 = 88; cc1 = 88; }
      ok = false;
      pos++;
    }
  }
  return out.subarray(0, o);
}

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

if (process.argv[2]) {
  const result = solve(readFileSync(process.argv[2]));
  if (process.argv[3]) writeFileSync(process.argv[3], result);
  else process.stdout.write(result);
} else {
  let files = null;
  try {
    files = readdirSync(inDir).filter((f) => f.endsWith('.in'));
  } catch {
    files = null;
  }
  if (files && files.length > 0) {
    mkdirSync(outDir, { recursive: true });
    for (const f of files) {
      const result = solve(readFileSync(join(inDir, f)));
      writeFileSync(join(outDir, f.slice(0, -3) + '.out'), result);
    }
  } else {
    process.stdout.write(solve(readFileSync(0)));
  }
}
