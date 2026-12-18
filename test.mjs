// Correctness tests: known IBANs, edge cases, and a fuzz comparison
// against an independent naive reference implementation.
// Run: node test.mjs
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const main = join(dirname(fileURLToPath(import.meta.url)), 'main.mjs');
const run = (input) =>
  execFileSync(process.execPath, [main], { input }).toString();

let failures = 0;
function check(name, input, expected) {
  const actual = run(input);
  if (actual !== expected) {
    failures++;
    const e = expected.split('\n'), a = actual.split('\n');
    const diff = e.findIndex((l, i) => l !== a[i]);
    console.log(`FAIL ${name}: first diff at line ${diff}: expected ${JSON.stringify(e[diff])}, got ${JSON.stringify(a[diff])} (input line ${JSON.stringify(input.split('\n')[diff])})`);
  }
}

// Known valid IBANs (ISO 13616 examples / widely published test IBANs).
const valid = [
  'GB82WEST12345698765432',
  'DE89370400440532013000',
  'FR1420041010050500013M02606',
  'CH9300762011623852957',
  'ES9121000418450200051332',
  'IT60X0542811101000000123456',
  'NL91ABNA0417164300',
  'BE68539007547034',
  'NO9386011117947', // 15 chars, minimum length
  'MT84MALT011000012345MTLCAST001S',
  'LC55HEMM000100010012001200023015',
  'gb82 west 1234 5698 7654 32', // lowercase + spaces
  '  DE89 3704 0044 0532 0130 00  ',
];
check('valid IBANs', valid.join('\n') + '\n',
  valid.map((s) => s.trim().slice(0, 2).toUpperCase() + ' VALID').join('\n') + '\n');

// Invalid variants and edge cases.
check('sample', 'GB82 WEST 1234 5698 7654 32\nDE89 3704 0044 0532 0130 01\n12345\n',
  'GB VALID\nDE INVALID\nXX INVALID\n');
check('wrong check digits', 'GB82WEST12345698765433\n', 'GB INVALID\n');
check('too short (14)', 'NO938601111794\n', 'NO INVALID\n');
check('too long (35)', 'GB82WEST12345698765432AAAAAAAAAAAAA\n', 'GB INVALID\n');
check('letter in check digits', 'GB8AWEST12345698765432\n', 'GB INVALID\n');
check('digit in country', 'G182WEST12345698765432\n', 'XX INVALID\n');
check('one leading letter', 'G\n', 'XX INVALID\n');
check('empty line', '\n', 'XX INVALID\n');
check('spaces only', '   \n', 'XX INVALID\n');
check('bad char in body', 'GB82WEST1234569876543!\n', 'GB INVALID\n');
check('empty input', '', '');
check('no trailing newline', 'GB82WEST12345698765432', 'GB VALID\n');
check('CRLF', 'GB82WEST12345698765432\r\n12345\r\n', 'GB VALID\nXX INVALID\n');
check('blank line between', 'GB82WEST12345698765432\n\nDE89370400440532013000\n',
  'GB VALID\nXX INVALID\nDE VALID\n');

// Independent naive reference (string/regex/BigInt-free digit loop).
function reference(line) {
  const s = line.replace(/ /g, '').toUpperCase();
  const cc = /^[A-Z]{2}/.test(s) ? s.slice(0, 2) : 'XX';
  if (s.length < 15 || s.length > 34 || !/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(s)) {
    return cc + ' INVALID';
  }
  const rearranged = s.slice(4) + s.slice(0, 4);
  let rem = 0;
  for (const ch of rearranged) {
    if (ch >= '0' && ch <= '9') rem = (rem * 10 + (ch.charCodeAt(0) - 48)) % 97;
    else rem = (rem * 100 + (ch.charCodeAt(0) - 55)) % 97;
  }
  return cc + (rem === 1 ? ' VALID' : ' INVALID');
}

// Deterministic fuzz: random candidates, mutations of valid IBANs,
// random lengths/casing/spacing/punctuation.
let seed = 123456789;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#-';
const lines = [];
for (let i = 0; i < 20000; i++) {
  let s;
  if (i % 2 === 0) {
    s = valid[Math.floor(rnd() * valid.length)].replace(/ /g, '');
    const muts = Math.floor(rnd() * 3);
    for (let m = 0; m < muts; m++) {
      const p = Math.floor(rnd() * s.length);
      s = s.slice(0, p) + chars[Math.floor(rnd() * chars.length)] + s.slice(p + 1);
    }
    if (rnd() < 0.3) s = s.toLowerCase();
    if (rnd() < 0.3) s = s.replace(/(.{4})/g, '$1 ').trim();
  } else {
    const len = Math.floor(rnd() * 40);
    s = '';
    for (let j = 0; j < len; j++) s += chars[Math.floor(rnd() * chars.length)];
  }
  lines.push(s);
}
const expected = lines.map(reference).join('\n') + '\n';
check('fuzz 20000 lines vs reference', lines.join('\n') + '\n', expected);

if (failures) {
  console.log(`${failures} test group(s) FAILED`);
  process.exit(1);
}
console.log('All tests passed (known IBANs, edge cases, 20000-line fuzz vs reference).');
