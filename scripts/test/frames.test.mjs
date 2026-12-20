// The frame summary: fps, median, 95th percentile and long frames.
import assert from "node:assert/strict";
import { summarize } from "../../app/src/lib/frameProbe.ts";

const sixty = Array(120).fill(16.67);
let s = summarize(sixty, 2);
assert.equal(s.fps, 60);
assert.equal(s.medianMs, 16.67);
assert.equal(s.long, 0);
s = summarize([...sixty.slice(0, 117), 33.3, 50, 16.67], 2.07);
assert.equal(s.long, 2, "two missed frames counted");
assert.equal(s.maxMs, 50);
assert.equal(summarize([], 0).fps, 0);
console.log("frames: summary PASS");
