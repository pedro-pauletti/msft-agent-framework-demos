export type FleetSource = "azure" | "synthetic";
export type FleetAgent = { name: string; version?: string; status?: string; team?: string };
export type FleetRates = Record<string, { input: number; output: number; source: string }>;
type FleetRow = {
  period: string; agent: string; model: string; version: string;
  runs: number; successes: number; errors: number; input: number; output: number;
  inferences: number; measured: number; complete: number; costInput: number; costOutput: number;
};
export type FleetData = {
  source: FleetSource; project?: string; hours: number; stepHours: number; since: string; firstPeriod: string; asOf: string;
  rows: FleetRow[]; latencies: { period?: string; agent?: string; p95?: number }[];
  rates: FleetRates; agents?: FleetAgent[];
};
export type FleetTotals = {
  runs: number; successes: number; errors: number; input: number; output: number; measured: number; inferences: number;
  priced: number; costInput: number; costOutput: number;
};

const blank = (): FleetTotals => ({
  runs: 0, successes: 0, errors: 0, input: 0, output: 0, measured: 0, inferences: 0,
  priced: 0, costInput: 0, costOutput: 0,
});
const hour = 3600000;

function sum(rows: FleetRow[], rates: FleetRates) {
  const total = blank();
  for (const row of rows) {
    total.runs += row.runs;
    total.successes += row.successes;
    total.errors += row.errors;
    total.input += row.input;
    total.output += row.output;
    total.measured += row.measured;
    total.inferences += row.inferences;
    if (row.complete && Object.hasOwn(rates, row.model)) {
      const rate = rates[row.model];
      total.priced += row.complete;
      total.costInput += row.costInput * rate.input / 1e6;
      total.costOutput += row.costOutput * rate.output / 1e6;
    }
  }
  return total;
}

export function fleetSummary(data: FleetData, agents: FleetAgent[], selected: string) {
  const definitions = new Map(agents.map((agent) => [agent.name, agent]));
  const byAgent = new Map<string, FleetRow[]>();
  const byPeriod = new Map<number, FleetRow[]>();
  for (const row of data.rows) {
    if (!definitions.has(row.agent)) definitions.set(row.agent, { name: row.agent });
    const list = byAgent.get(row.agent) ?? [];
    list.push(row);
    byAgent.set(row.agent, list);
    if (selected && row.agent !== selected) continue;
    const period = Date.parse(row.period);
    const bucket = byPeriod.get(period) ?? [];
    bucket.push(row);
    byPeriod.set(period, bucket);
  }
  const latencyByAgent = new Map<string, number>();
  const latencyByPeriod = new Map<number, number>();
  for (const entry of data.latencies) {
    if (entry.p95 === undefined) continue;
    const agent = entry.agent || "";
    if (!entry.period) latencyByAgent.set(agent, entry.p95);
    else if (agent === selected) latencyByPeriod.set(Date.parse(entry.period), entry.p95);
  }
  const visible = selected ? data.rows.filter((row) => row.agent === selected) : data.rows;
  const periods = [];
  for (let at = Date.parse(data.firstPeriod); at < Date.parse(data.asOf); at += data.stepHours * hour) {
    periods.push({ at, ...sum(byPeriod.get(at) ?? [], data.rates), p95: latencyByPeriod.get(at) });
  }
  const agentsWithTotals = [...definitions.values()].map((agent) => {
    const rows = byAgent.get(agent.name) ?? [];
    return {
      ...agent, ...sum(rows, data.rates), p95: latencyByAgent.get(agent.name),
      models: [...new Set(rows.map((row) => row.model).filter(Boolean))],
      observedVersions: [...new Set(rows.map((row) => row.version).filter(Boolean))],
    };
  });
  return {
    periods, agents: agentsWithTotals,
    totals: { ...sum(visible, data.rates), p95: latencyByAgent.get(selected) },
  };
}

const integer = new Intl.NumberFormat("pt-BR");
const compactNumber = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const usd = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD", maximumFractionDigits: 4 });
const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const dateTime = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const chartTime = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", hour: "2-digit", minute: "2-digit" });
const chartDate = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", day: "2-digit", month: "2-digit" });

export const count = (value: number) => integer.format(value);
export const compact = (value: number) => compactNumber.format(value);
export const money = (value?: number) => value === undefined ? "—" : usd.format(value);
export const pct = (value?: number) => value === undefined ? "—" : percent.format(value);
export const duration = (value?: number) => value === undefined ? "—" : `${number.format(value / 1000)} s`;
export const date = (value: number | string) => dateTime.format(new Date(value));
export const axisDate = (at: number, days: boolean) => (days ? chartDate : chartTime).format(at);
export const spend = (total: FleetTotals) => total.priced ? total.costInput + total.costOutput : undefined;
export const perThousand = (total: FleetTotals) => total.runs && total.priced && total.priced === total.inferences
  ? (total.costInput + total.costOutput) * 1000 / total.runs : undefined;
