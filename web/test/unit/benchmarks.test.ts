import { expect, test } from "bun:test";

import contract from "../../../.performance/contract.json";
import { browserName, workloads } from "../../lib/benchmarks";

test("the page shows every counted operation and only declared counters", () => {
  expect(workloads.flatMap(({ operations }) => operations)).toEqual(
    contract.operations.map(({ id }) => id),
  );
  for (const workload of workloads) {
    const declared = contract.operations
      .filter(({ id }) => workload.operations.includes(id))
      .flatMap(({ metrics }) => metrics.map(({ name }) => name));
    for (const { counter } of workload.columns) {
      expect(declared).toContain(counter);
      for (const row of workload.rows) expect(row.counts[counter]).toBeNumber();
    }
  }
});

test("measured times name the browser", () => {
  const chrome = "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36";
  expect(browserName(`Mozilla/5.0 (X11; Linux x86_64) ${chrome}`)).toBe("Chrome 150 on Linux");
  expect(browserName(`Mozilla/5.0 (Windows NT 10.0) ${chrome} Edg/150.0.0.0`)).toBe(
    "Edge 150 on Windows",
  );
  expect(browserName("something else")).toBe("an unknown browser on an unknown system");
});
