import { expect, test } from "bun:test";

import { fewestTestsWords, gridStepWords, sweepStepWords, times } from "../../lib/words";

test("a grid step says how many pairs are new", () => {
  const cell = { members: [1, 2, 3], candidateCount: 3, testedCount: 1, overlapCount: 1 };
  expect(gridStepWords(cell)).toBe(
    "The yellow cell holds 3 boxes, which make 3 pairs. 2 were tested in an earlier cell, 1 is tested now. 1 overlaps.",
  );
  expect(gridStepWords({ ...cell, testedCount: 3, overlapCount: 0 })).toEndWith(
    "All of them are tested now. None overlap.",
  );
  expect(gridStepWords({ ...cell, testedCount: 0 })).toContain("nothing is tested twice");
  expect(gridStepWords({ ...cell, members: [1], candidateCount: 0 })).toBe(
    "The yellow cell holds 1 box, so there is no pair to test here.",
  );
});

test("a sweep step says which boxes left and which are tested", () => {
  const step = { current: 7, intervalMin: -3.25, expired: [1], testedCount: 2, overlapCount: 0 };
  expect(sweepStepWords(step)).toBe(
    "The blue plane reaches the yellow box 7 at x = -3.3. 1 box ended before that and leaves the list. It is tested against the 2 boxes that are still open. None overlap.",
  );
  expect(sweepStepWords({ ...step, expired: [], testedCount: 0 })).toEndWith(
    "No other box is open there, so nothing is tested.",
  );
});

test("the result names the algorithm with the fewest tests", () => {
  const others = [
    { label: "Octree", tests: 200 },
    { label: "Uniform grid", tests: 48 },
  ];
  expect(fewestTestsWords(others, 4800)).toBe(
    "Uniform grid needs the fewest box tests, 48. Testing every pair takes 4,800, 100 times as many.",
  );
  expect(fewestTestsWords(others, 48)).toStartWith("No algorithm saves anything here");
  expect(times(2.04)).toBe("2");
});
