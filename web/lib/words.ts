/** Sentences that say what an algorithm did, built from its counts. */

export const count = (value: number) => value.toLocaleString("en-US");
const plural = (value: number, one: string, many = `${one}s`) =>
  `${count(value)} ${value === 1 ? one : many}`;

/** How many times larger, in a precision that is worth reading. */
export const times = (ratio: number) =>
  ratio >= 10 ? count(Math.round(ratio)) : ratio.toFixed(1).replace(".0", "");

export function gridStepWords(step: {
  members: readonly number[];
  candidateCount: number;
  testedCount: number;
  overlapCount: number;
}): string {
  const boxes = step.members.length;
  if (step.candidateCount === 0) {
    return `The yellow cell holds ${plural(boxes, "box", "boxes")}, so there is no pair to test here.`;
  }
  const pairs = `The yellow cell holds ${boxes} boxes, which make ${plural(step.candidateCount, "pair")}.`;
  if (step.testedCount === 0) {
    return `${pairs} All of them were tested in an earlier cell, so nothing is tested twice.`;
  }
  const skipped = step.candidateCount - step.testedCount;
  const tested = skipped
    ? `${count(skipped)} ${skipped === 1 ? "was" : "were"} tested in an earlier cell, ${count(step.testedCount)} ${step.testedCount === 1 ? "is" : "are"} tested now.`
    : step.candidateCount === 1
      ? "It is tested now."
      : "All of them are tested now.";
  return `${pairs} ${tested} ${overlapWords(step.overlapCount)}`;
}

export function sweepStepWords(step: {
  current: number;
  intervalMin: number;
  expired: readonly number[];
  testedCount: number;
  overlapCount: number;
}): string {
  const reached = `The blue plane reaches the yellow box ${step.current} at x = ${step.intervalMin.toFixed(1)}.`;
  const expired = step.expired.length
    ? ` ${plural(step.expired.length, "box", "boxes")} ended before that and ${step.expired.length === 1 ? "leaves" : "leave"} the list.`
    : "";
  if (step.testedCount === 0) {
    return `${reached}${expired} No other box is open there, so nothing is tested.`;
  }
  return `${reached}${expired} It is tested against the ${plural(step.testedCount, "box that is", "boxes that are")} still open. ${overlapWords(step.overlapCount)}`;
}

const overlapWords = (overlaps: number) =>
  overlaps === 0
    ? "None overlap."
    : `${count(overlaps)} ${overlaps === 1 ? "overlaps" : "overlap"}.`;

export type TestCount = { label: string; tests: number };

/** States who needs the fewest tests and how far away the reference is. */
export function fewestTestsWords(others: readonly TestCount[], naive: number): string {
  const [best] = [...others].sort((left, right) => left.tests - right.tests);
  if (!best) return "";
  if (best.tests >= naive) {
    return `No algorithm saves anything here: all of them need ${count(naive)} box tests.`;
  }
  const ratio = best.tests === 0 ? "" : `, ${times(naive / best.tests)} times as many`;
  return `${best.label} needs the fewest box tests, ${count(best.tests)}. Testing every pair takes ${count(naive)}${ratio}.`;
}
