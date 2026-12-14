# 5-Bit Packed Pair Table: Exact Top-10 Word Frequency

![make.fun](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)
![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/hanifestore/word-freq-packed-top10/rank.svg)
![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/hanifestore/word-freq-packed-top10/reward.svg)

Entry for the make.fun bounty
[Fastest Top-10 Word Frequency Sprint in Node](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636):
read the lowercase ASCII text in `/input/<id>.in`, write the ten most
frequent words to `/output/<id>.out` as `<word> <count>`, count descending,
ties in ascending lexicographic order.

## How it works

- Words of up to 12 letters are packed into two 32-bit words, 5 bits per
  letter, left-aligned — so numeric order of the packed pair is exactly
  lexicographic order, and tie-breaking needs no string compares.
- Packed words are counted in a custom open-addressing table over typed
  arrays (`hi`, `lo`, `count` per slot). No string is allocated for them,
  and identity is the exact packed pair, never a hash alone, so crafted
  hash-collision word pairs stay distinct.
- Words longer than 12 letters are counted exactly in a `Map` keyed by the
  word itself (so `constructor` and 3,000-letter words are safe).
- A head sample detects long-word-dominated text, where native
  split-and-count beats a per-byte scan; that path is taken instead.
- Selection is bounded: only the best ten are kept, and distinct words are
  never all sorted. The table grows by rehashing past 3/4 load.
- `require` instead of `import`, and an explicit exit after the synchronous
  write, both measured cheaper at startup.

## Verification

- All 4 public examples pass (`grade-local`, process driver: 100/100).
- 3,213 randomized fuzz cases against an independent Python reference —
  empty and whitespace-only input, fewer than ten distinct words, ties at
  the tenth place, prefix words (`ab`/`aba`/`abb`), `constructor`, word
  lengths around the 6/12/13-letter packing boundaries, 3,000-letter words
  sharing a 2,999-letter prefix, long-word-dominated text, 60,000 distinct
  words (table growth), and counts past 65,535 — all match.
- Two runs on the practice input are byte-identical.
- Local bench (median of 21, practice input, process spawn included):
  this entry about half the net CPU of a latin1-scan + `Map` baseline
  measured beside it.

## License

MIT — see `LICENSE`.
