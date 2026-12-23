import { expect, test } from "bun:test";

import { addresses, events } from "../journeys/model";
import { name, planJourneys } from "../journeys/plan";

test("the journeys reach every address and use every action", () => {
  const { journeys, covered } = planJourneys();
  const reached = new Set(
    [...covered]
      .filter((goal) => goal.includes(" | "))
      .map((goal) => goal.split(/ (in|used|\|) ?/)[0]),
  );
  expect([...reached].sort()).toEqual(Object.keys(addresses).sort());
  for (const event of events) expect(covered).toContain(name(event));
  expect(journeys.length).toBeLessThan(15);
});
