import assert from "node:assert/strict";
import { test } from "node:test";
import { fleetSummary, perThousand, spend } from "../app/fleet-model.ts";

const firstPeriod = "2026-12-02T18:00:00Z";
const row = {
  period: firstPeriod, version: "1", runs: 40, successes: 36, errors: 3, input: 2020, output: 1000,
  costInput: 2000, costOutput: 1000, inferences: 41, complete: 40, measured: 41,
};
const data = {
  source: "azure", firstPeriod, asOf: "2026-12-02T19:58:00Z", stepHours: 1,
  rows: [
    { ...row, agent: "priced", model: "confirmed" },
    { ...row, agent: "unknown", model: "unlisted" },
  ],
  rates: { confirmed: { input: 2, output: 8, source: "Verified" } },
  latencies: [
    { p95: 2049 }, { agent: "priced", p95: 2000 }, { period: firstPeriod, p95: 2563 },
    { period: firstPeriod, agent: "priced", p95: 1800 },
  ],
};

test("only complete usage with a matching rate enters cost; incomplete coverage hides the efficiency ratio", () => {
  const { totals, agents } = fleetSummary(data, [{ name: "unobserved", version: "2" }], "");
  assert.equal(totals.runs, 80);
  assert.equal(totals.priced, 40);
  assert.equal(totals.inferences, 82);
  assert.equal(spend(totals), 0.012);
  assert.equal(perThousand(totals), undefined);
  assert.equal(spend(agents.find((agent) => agent.name === "unknown")), undefined);
  assert.equal(agents.find((agent) => agent.name === "unobserved").runs, 0);
});

test("drill-down uses scoped percentiles and leaves empty windows without latency", () => {
  const fleet = fleetSummary(data, [], "");
  const filtered = fleetSummary(data, [], "priced");
  assert.deepEqual(fleet.periods.map((period) => period.p95), [2563, undefined]);
  assert.equal(fleet.totals.p95, 2049);
  assert.deepEqual(filtered.periods.map((period) => period.p95), [1800, undefined]);
  assert.equal(filtered.totals.p95, 2000);
  assert.equal(filtered.totals.runs, 40);
});
