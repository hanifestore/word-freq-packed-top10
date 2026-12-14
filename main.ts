// Packed top-10 word frequency.
//
// Words of up to 12 letters are packed into two 32-bit words (5 bits per
// letter, left-aligned, so numeric order of the pair is lexicographic order)
// and counted in a custom open-addressing table over typed arrays: no string
// is allocated for them, and identity is the exact packed pair, never a hash
// alone. Longer words are counted exactly in a Map keyed by the word itself.
// If a sample shows the text is dominated by long words, native split+Map
// beats a per-byte scan, so that path is taken instead. Selection is bounded:
// only the best ten are kept, distinct words are never all sorted.
// require, not import: measurably cheaper startup under Node's type stripping.
const { readdirSync, readFileSync, writeFileSync } = require("node:fs");

const inDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const files = readdirSync(inDir);
const name = files.find((f) => f.endsWith(".in")) || files[0];
const buf = readFileSync(inDir + "/" + name);
const n = buf.length;

function decode(hi, lo) {
  let s = "";
  for (let k = 5; k >= 0; k--) {
    const v = (hi >>> (k * 5)) & 31;
    if (v) s += String.fromCharCode(96 + v);
  }
  for (let k = 5; k >= 0; k--) {
    const v = (lo >>> (k * 5)) & 31;
    if (v) s += String.fromCharCode(96 + v);
  }
  return s;
}

// Bounded best-ten selection shared by both paths. Entries are
// [count, hi, lo, wordOrNull]; packed entries compare lexicographically by
// (hi, lo), long entries by their word.
const bCount = new Int32Array(10);
const bHi = new Uint32Array(10);
const bLo = new Uint32Array(10);
const bWord = new Array(10).fill(null);
let nb = 0;
function consider(count, hi, lo, word) {
  if (nb === 10) {
    const tc = bCount[9];
    if (count < tc) return;
    if (count === tc) {
      if (word === null && bWord[9] === null) {
        if (hi > bHi[9] || (hi === bHi[9] && lo >= bLo[9])) return;
      } else {
        const bw = bWord[9] === null ? decode(bHi[9], bLo[9]) : bWord[9];
        const cw = word === null ? decode(hi, lo) : word;
        if (cw >= bw) return;
      }
    }
  }
  let pos = nb < 10 ? nb : 9;
  while (pos > 0) {
    const pc = bCount[pos - 1];
    if (pc > count) break;
    if (pc === count) {
      if (word === null && bWord[pos - 1] === null) {
        if (bHi[pos - 1] < hi || (bHi[pos - 1] === hi && bLo[pos - 1] < lo)) break;
      } else {
        const bw = bWord[pos - 1] === null ? decode(bHi[pos - 1], bLo[pos - 1]) : bWord[pos - 1];
        const cw = word === null ? decode(hi, lo) : word;
        if (bw < cw) break;
      }
    }
    bCount[pos] = pc;
    bHi[pos] = bHi[pos - 1];
    bLo[pos] = bLo[pos - 1];
    bWord[pos] = bWord[pos - 1];
    pos--;
  }
  bCount[pos] = count;
  bHi[pos] = hi;
  bLo[pos] = lo;
  bWord[pos] = word;
  if (nb < 10) nb++;
}

// Sample the head: long-word-dominated text goes to the native path.
const sn = n < 8192 ? n : 8192;
let sLetters = 0;
let sWords = 0;
let inWord = false;
for (let i = 0; i < sn; i++) {
  const c = buf[i];
  if (c >= 97 && c <= 122) {
    sLetters++;
    if (!inWord) {
      sWords++;
      inWord = true;
    }
  } else {
    inWord = false;
  }
}

if (sWords > 0 && sLetters > sWords * 24) {
  const parts = buf.toString("latin1").split(/[^a-z]+/);
  const counts = new Map();
  for (let i = 0; i < parts.length; i++) {
    const w = parts[i];
    if (w) counts.set(w, (counts.get(w) || 0) + 1);
  }
  for (const [w, c] of counts) consider(c, 0, 0, w);
} else {
  let cap = 16384;
  while (cap < 131072 && cap * 8 < n) cap <<= 1;
  let mask = cap - 1;
  let shift = 32 - (31 - Math.clz32(cap));
  let tab = new Uint32Array(cap * 3); // hi, lo, count per slot; hi = 0 is empty
  let occ = new Int32Array(cap); // occupied slot indices, for selection
  let nOcc = 0;
  const longCounts = new Map();
  let hi = 0;
  let lo = 0;
  let len = 0;
  let start = -1;
  for (let i = 0; i <= n; i++) {
    const c = i < n ? buf[i] : 32;
    if (c >= 97 && c <= 122) {
      if (len === 0) start = i;
      if (len < 6) hi = (hi << 5) | (c - 96);
      else if (len < 12) lo = (lo << 5) | (c - 96);
      len++;
    } else if (len > 0) {
      if (len <= 12) {
        const hiN = len < 6 ? hi << ((6 - len) * 5) : hi;
        const loN = len > 6 ? lo << ((12 - len) * 5) : 0;
        let idx = Math.imul(hiN ^ loN, 2654435761) >>> shift;
        for (;;) {
          const t = idx * 3;
          const th = tab[t];
          if (th === 0) {
            tab[t] = hiN;
            tab[t + 1] = loN;
            tab[t + 2] = 1;
            occ[nOcc++] = idx;
            if (nOcc * 4 > cap * 3) {
              const old = tab;
              const oldOcc = occ;
              const oldN = nOcc;
              cap <<= 1;
              mask = cap - 1;
              shift = 32 - (31 - Math.clz32(cap));
              tab = new Uint32Array(cap * 3);
              occ = new Int32Array(cap);
              nOcc = 0;
              for (let j = 0; j < oldN; j++) {
                const ot = oldOcc[j] * 3;
                const oh = old[ot];
                const ol = old[ot + 1];
                let ni = Math.imul(oh ^ ol, 2654435761) >>> shift;
                while (tab[ni * 3] !== 0) ni = (ni + 1) & mask;
                tab[ni * 3] = oh;
                tab[ni * 3 + 1] = ol;
                tab[ni * 3 + 2] = old[ot + 2];
                occ[nOcc++] = ni;
              }
            }
            break;
          }
          if (th === hiN && tab[t + 1] === loN) {
            tab[t + 2]++;
            break;
          }
          idx = (idx + 1) & mask;
        }
      } else {
        const w = buf.toString("latin1", start, i);
        longCounts.set(w, (longCounts.get(w) || 0) + 1);
      }
      hi = 0;
      lo = 0;
      len = 0;
    }
  }
  for (let i = 0; i < nOcc; i++) {
    const t = occ[i] * 3;
    const count = tab[t + 2];
    if (nb === 10 && count < bCount[9]) continue;
    consider(count, tab[t], tab[t + 1], null);
  }
  for (const [w, c] of longCounts) consider(c, 0, 0, w);
}

let out = "";
for (let i = 0; i < nb; i++) {
  out += (bWord[i] === null ? decode(bHi[i], bLo[i]) : bWord[i]) + " " + bCount[i] + "\n";
}
writeFileSync(outDir + "/" + name.replace(/\.in$/, ".out"), out);
process.exit(0);
