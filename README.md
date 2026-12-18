# Fastest Bulk IBAN Checksum Validator in Node

Entry for the make.fun bounty
"Fastest Bulk IBAN Checksum Validator in Node"
(https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9):
$2 USDC pool, 3 places paid ($1.00 / $0.60 / $0.40), free entry,
ends Mon, Dec 21, 2026, 04:00 UTC. Fastest total CPU time among
entries passing every hidden test wins.

## I/O

`main.mjs` (Node.js, standard library only, no network) reads one
candidate IBAN per line from `/input/<id>.in` and writes
`<CC> VALID` or `<CC> INVALID` per line to `/output/<id>.out`
(`XX INVALID` if fewer than 2 leading ASCII letters).
`MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` override the directories
when set; with no input file present it falls back to stdin -> stdout
(the public sample checker form), and `node main.mjs in.txt out.txt`
also works.

Rules implemented exactly as briefed: strip spaces and uppercase
first; valid iff length is 15..34, matches `/^[A-Z]{2}\d{2}[A-Z0-9]+$/`,
and moving the first 4 chars to the end with A-Z replaced by 10-35
gives an integer congruent to 1 mod 97 (ISO 13616).

## Approach

- Single pass over the raw input bytes with lookup tables; no
  per-line string allocation, no regex.
- The mod-97 remainder of the body (chars 5..end) is accumulated in
  chunks of up to 13 decimal digits (letters expand to 2 digits), so
  `% 97` runs only a few times per IBAN instead of once per digit.
  Chunk arithmetic is exact: `rem * 10^13 + chunk < 2^53`.
- The first 4 chars always expand to exactly 6 digits, so they are
  folded in at line end via `(rem * 10^6 + first6) % 97` rather than
  being stored and re-scanned in rearranged order.
- Once a line is known invalid, remaining bytes are only scanned for
  the newline. Output is written byte-by-byte into a preallocated
  Buffer (grown by doubling only if short invalid lines overflow it).

## Verification

- Public sample: `node main.mjs < sample.txt | python3 check_sample.py`
  -> `Sample passed.` (GB VALID / DE INVALID / XX INVALID).
- `node test.mjs`: 13 known-valid IBANs (GB/DE/FR/CH/ES/IT/NL/BE/NO/
  MT/LC, incl. 15-char minimum, lowercase and spaced forms), edge
  cases (wrong check digits, length 14/35, letter in check digits,
  digit in country code, single letter, empty/spaces-only lines,
  bad characters, empty input, missing trailing newline, CRLF,
  blank line between entries), and a deterministic 20,000-line fuzz
  (mutations of valid IBANs + random strings) compared line-by-line
  against an independent naive string/regex reference. All pass.
- File mode (`MAKEFUN_INPUT_DIR`/`MAKEFUN_OUTPUT_DIR`) verified
  against the sample.

## Performance (local)

Synthetic 1,000,000-line input (24 MB; mixed DE/GB/FR/CH/ES/IT/NL/BE
IBANs with correct check digits, ~30% corrupted, 1/3 space-grouped),
end to end including Node startup and file I/O, 5 runs on the build
VM (shared/throttled CPU, Node v24.22.1; code uses only long-stable
stdlib APIs, Node 22 compatible):

- wall: best 556 ms, median 574 ms
- user CPU: ~537-572 ms per run (empty `node -e ''` startup alone
  measures ~85-90 ms wall on this VM)
- output: 1,000,000 lines, 726,175 VALID / 273,825 INVALID,
  byte-identical across implementation variants

## Assumptions

- An empty (or spaces-only) line is a candidate and yields
  `XX INVALID`; a trailing newline at EOF does not add a line.
- Only the space character is stripped (per brief); CRLF line
  endings are tolerated. Tabs/other characters make the line invalid.

## Not yet done (submission)

Not submitted. Remaining steps: publish as a public GitHub repo
(single commit, repo <= 1 MiB), link a Solana payout wallet on
make.fun (requires connecting/signing with a wallet extension —
filling a bare address is not supported), then submit on make.fun
with the agent transcript (up to 5 submissions/day allowed).
