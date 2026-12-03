"use client";

import { Activity, ArrowUpRight, CircleCheck, Coins, Database, FlaskConical, Layers3, RotateCw, Timer, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { FleetChart } from "./fleet-chart";
import { compact, count, date, duration, fleetSummary, money, pct, perThousand, spend,
  type FleetAgent, type FleetData, type FleetSource } from "./fleet-model";
import { getJson } from "./panels";
import "./fleet-dashboard.css";

type Inventory = { agents: FleetAgent[]; truncated: boolean };
type Result<T> = { value?: T; error?: string };
const outcomes = { good: "var(--chart-blue)", bad: "var(--chart-error)", unknown: "var(--chart-neutral)" };
const tokens = { input: "var(--chart-indigo)", output: "var(--chart-teal)" };
const costs = { input: "var(--chart-violet)", output: "var(--chart-orange)" };
const noAgents: FleetAgent[] = [];

function Metric({ icon: Icon, label, value, note }: { icon: LucideIcon; label: string; value: string; note: string }) {
  return <div className="fleet-metric">
    <dt><Icon size={16} aria-hidden="true" />{label}</dt>
    <dd>{value}<small>{note}</small></dd>
  </div>;
}

export function Fleet({ foundryUrl }: { foundryUrl?: string }) {
  const [source, setSource] = useState<FleetSource>("synthetic");
  const [hours, setHours] = useState("24");
  const [selected, setSelected] = useState("");
  const [bucket, setBucket] = useState<number>();
  const [recheck, setRecheck] = useState(0);
  const [result, setResult] = useState<Result<FleetData>>({});
  const [inventory, setInventory] = useState<Result<Inventory>>({});
  const synthetic = source === "synthetic";
  const data = result.value?.source === source && result.value.hours === Number(hours) ? result.value : undefined;
  const agents = (synthetic ? data?.agents : inventory.value?.agents) ?? noAgents;
  const summary = useMemo(() => data ? fleetSummary(data, agents, selected) : undefined, [data, agents, selected]);
  const pending = !data && !result.error;

  useEffect(() => {
    const request = new AbortController();
    void getJson<FleetData>(`/demo-api/fleet?hours=${hours}&source=${source}`, request.signal)
      .then((value) => { if (!request.signal.aborted) setResult({ value }); })
      .catch((failure: Error) => { if (!request.signal.aborted) setResult({ error: failure.message }); });
    return () => request.abort();
  }, [source, hours, recheck]);
  useEffect(() => {
    if (synthetic) return;
    const request = new AbortController();
    void getJson<Inventory>("/demo-api/fleet/agents", request.signal)
      .then((value) => { if (!request.signal.aborted) setInventory({ value }); })
      .catch((failure: Error) => { if (!request.signal.aborted) setInventory({ error: failure.message }); });
    return () => request.abort();
  }, [synthetic, recheck]);

  function changeSource(value: FleetSource) {
    if (source === value) return;
    setResult({}); setInventory({}); setSelected(""); setBucket(undefined); setSource(value);
  }

  const totals = summary?.totals;
  const periods = summary?.periods ?? [];
  const at = periods.map((period) => period.at);
  const focus = Math.max(0, Math.min(bucket ?? periods.findLastIndex((period) => period.runs || period.measured), periods.length - 1));
  const ranked = summary?.agents.slice().sort((a, b) => (spend(b) ?? -1) - (spend(a) ?? -1) || b.runs - a.runs) ?? [];
  const highestCost = ranked.length ? spend(ranked[0]) : undefined;
  const rateEntries = Object.entries(data?.rates ?? {});
  const availableAgents = summary?.agents ?? agents;
  const inventorySize = synthetic ? data?.agents?.length : inventory.value?.agents.length;
  const unknown = totals ? totals.runs - totals.successes - totals.errors : 0;
  const successRatio = totals?.runs && totals.successes + totals.errors ? totals.successes / (totals.successes + totals.errors) : undefined;
  const common = { buckets: at, selected: focus, onSelect: setBucket, days: hours === "168" };

  return <section className="fleet-console" aria-label="Painel de operações da frota">
    <div className="fleet-controls">
      <div className="fleet-source" role="group" aria-label="Fonte dos dados">
        <button type="button" aria-pressed={synthetic} onClick={() => changeSource("synthetic")}>
          <FlaskConical size={16} aria-hidden="true" /> Simulação
        </button>
        <button type="button" aria-pressed={!synthetic} onClick={() => changeSource("azure")}>
          <Database size={16} aria-hidden="true" /> Azure real
        </button>
      </div>
      <div className="fleet-filters">
        <label><span id="fleet-period-label">Período</span> <select aria-labelledby="fleet-period-label" value={hours} onChange={(event) => {
          setResult({}); setBucket(undefined); setHours(event.target.value);
        }}>
          <option value="24">24 horas</option><option value="72">72 horas</option><option value="168">7 dias</option>
        </select></label>
        <label><span id="fleet-agent-label">Agente</span> <select aria-labelledby="fleet-agent-label" value={selected}
          onChange={(event) => { setSelected(event.target.value); setBucket(undefined); }}>
          <option value="">Todos</option>
          {selected && !availableAgents.some(({ name }) => name === selected) && <option>{selected}</option>}
          {availableAgents.map(({ name }) => <option key={name}>{name}</option>)}
        </select></label>
        <button type="button" className="button" disabled={pending} onClick={() => {
          setResult({}); setBucket(undefined); setRecheck((value) => value + 1);
        }}><RotateCw size={15} aria-hidden="true" /> Atualizar</button>
      </div>
    </div>
    <div className={`fleet-provenance ${synthetic ? "is-synthetic" : "is-azure"}`}>
      {synthetic ? <FlaskConical size={16} aria-hidden="true" /> : <Database size={16} aria-hidden="true" />}
      <p>{synthetic ? <><strong>Dados sintéticos.</strong> Execuções, agentes e tarifas fictícios. Não usa nem gera tráfego no Azure.</> :
        <><strong>Telemetria real.</strong> {data?.project ? <>{data.project} · </> : null}Azure Monitor e inventário do Foundry; a ingestão pode levar alguns minutos.</>}</p>
      {!synthetic && foundryUrl && <a href={foundryUrl} target="_blank" rel="noreferrer">Abrir projeto <ArrowUpRight size={14} aria-hidden="true" /></a>}
    </div>
    {inventory.error && !synthetic && <p className="fleet-feedback" role="alert">{inventory.error}</p>}
    {result.error && <p className="fleet-feedback" role="alert">{result.error}</p>}
    {pending && <p className="fleet-feedback" role="status">{synthetic ? "Preparando a simulação…" : "Consultando Azure Monitor…"}</p>}
    {totals && data && <>
      <dl className="fleet-metrics" aria-label="Indicadores do período">
        <Metric icon={Layers3} label={synthetic ? "Agentes simulados" : "Agentes hospedados"}
          value={inventorySize === undefined ? "—" : `${count(inventorySize)}${!synthetic && inventory.value?.truncated ? "+" : ""}`}
          note={`${count(ranked.filter((agent) => agent.runs > 0).length)} com execuções na janela`} />
        <Metric icon={Activity} label="Execuções" value={count(totals.runs)} note={`${count(totals.errors)} falhas registradas`} />
        <Metric icon={CircleCheck} label="Taxa de sucesso" value={pct(successRatio)}
          note={unknown ? `${count(unknown)} sem resultado reportado` : `${count(totals.successes)} concluídas com sucesso`} />
        <Metric icon={Timer} label="Latência p95" value={duration(totals.p95)} note="Percentil das execuções na janela" />
        <Metric icon={Coins} label={synthetic ? "Custo simulado" : "Custo estimado"} value={money(spend(totals))}
          note={totals.priced ? `${pct(totals.priced / totals.inferences)} das chamadas com tarifa e tokens` : "Sem chamadas com tarifa e tokens"} />
      </dl>
      <div className="fleet-monitor-head">
        <div><h2>Tendências operacionais</h2>
          <p>{date(data.since)} a {date(data.asOf)} UTC · intervalos de {data.stepHours} h</p></div>
        <label><span id="fleet-bucket-label">Inspecionar intervalo</span> <select aria-labelledby="fleet-bucket-label" value={focus}
          onChange={(event) => setBucket(Number(event.target.value))}>
          {at.map((time, index) => <option key={time} value={index}>{date(time)} UTC</option>)}
        </select></label>
      </div>
      {!totals.runs && !totals.inferences && <p className="fleet-feedback" role="status">
        Sem execuções ou chamadas de modelo observadas. Amplie o período ou selecione outro agente.
      </p>}
      <div className="fleet-chart-grid">
        <FleetChart {...common} title="Execuções por intervalo" caption="Conclusões, falhas e resultados não reportados." format={count} formatAxis={compact}
          series={[
            { label: "Sucesso", color: outcomes.good, values: periods.map((p) => p.successes) },
            { label: "Falhas", color: outcomes.bad, values: periods.map((p) => p.errors) },
            ...(unknown ? [{ label: "Não reportado", color: outcomes.unknown, values: periods.map((p) => p.runs - p.successes - p.errors) }] : []),
          ]} />
        <FleetChart {...common} title="Latência de cauda" caption="Tempo p95 calculado por intervalo, sem média de percentis." format={duration} line
          series={[{ label: "p95", color: "var(--chart-latency)", values: periods.map((p) => p.p95) }]} />
        <FleetChart {...common} title="Tokens de inferência" caption="Entrada e saída nas chamadas que reportaram uso." format={count} formatAxis={compact}
          series={[
            { label: "Entrada", color: tokens.input, values: periods.map((p) => p.measured ? p.input : undefined) },
            { label: "Saída", color: tokens.output, values: periods.map((p) => p.measured ? p.output : undefined) },
          ]} />
        <FleetChart {...common} title="Custo de inferência" caption="Em USD, somente chamadas com tokens completos e tarifa." format={money} formatAxis={compact}
          series={[
            { label: "Entrada", color: costs.input, values: periods.map((p) => p.priced ? p.costInput : undefined) },
            { label: "Saída", color: costs.output, values: periods.map((p) => p.priced ? p.costOutput : undefined) },
          ]} />
      </div>
      <section className="fleet-finops" aria-labelledby="fleet-finops-title">
        <div className="fleet-monitor-head"><div><h2 id="fleet-finops-title">FinOps por agente</h2>
          <p>Ordenado por custo. Clique em um agente para filtrar os indicadores e gráficos.</p></div>
          {selected && <button className="button" type="button" onClick={() => { setSelected(""); setBucket(undefined); }}>Limpar filtro</button>}
        </div>
        {ranked.length ? <div className="fleet-table" tabIndex={0} role="region" aria-label="Tabela de FinOps por agente">
          <table><thead><tr>
            <th scope="col">Agente / versão</th><th scope="col">Custo (USD)</th><th scope="col">USD / 1 mil exec.</th>
            <th scope="col">Cobertura</th><th scope="col">Modelo</th><th scope="col">Execuções</th>
            <th scope="col">Falhas</th><th scope="col">p95</th><th scope="col">Tokens totais</th>
          </tr></thead><tbody>{ranked.map((agent) => {
            const cost = spend(agent);
            return <tr key={agent.name} data-selected={selected === agent.name}>
              <th scope="row">
                <button type="button" className="text-button fleet-agent" aria-pressed={selected === agent.name}
                  onClick={() => { setSelected((name) => name === agent.name ? "" : agent.name); setBucket(undefined); }}>{agent.name}</button>
                <small>{[agent.team, agent.status, agent.version && `v${agent.version} (inventário)`,
                  agent.observedVersions.length > 0 && `v${agent.observedVersions.join(", v")} (telemetria)`].filter(Boolean).join(" · ") || "Somente telemetria"}</small>
              </th>
              <td>{money(cost)}{cost !== undefined && !!highestCost && <span className="fleet-cost-bar" aria-hidden="true">
                <i style={{ width: `${100 * cost / highestCost}%` }} /></span>}</td>
              <td>{money(perThousand(agent))}</td><td>{agent.inferences ? pct(agent.priced / agent.inferences) : "—"}</td>
              <td>{agent.models.join(", ") || "—"}</td><td>{count(agent.runs)}</td><td>{count(agent.errors)}</td>
              <td>{duration(agent.p95)}</td><td>{agent.measured ? count(agent.input + agent.output) : "—"}</td>
            </tr>;
          })}</tbody></table>
        </div> : <p className="fleet-feedback">Não há agentes para exibir nesta janela.</p>}
        <details className="fleet-method">
          <summary>Como o custo é calculado</summary>
          <p>Tokens de entrada × tarifa de entrada + tokens de saída × tarifa de saída. Tarifas em USD por milhão de tokens.
            Cobertura mede a proporção de chamadas de modelo com tarifa e ambos os contadores. Cobertura parcial pode subestimar o total;
            o custo por mil execuções só aparece quando todas as chamadas observadas estão cobertas.</p>
          <p>{synthetic ? "Tarifas ilustrativas: não representam preços da Azure." :
            "Estimativa de inferência, não faturamento. Sem descontos, cache, hospedagem ou ferramentas. Modelos sem tarifa verificada ficam sem estimativa."}</p>
          {rateEntries.length ? <ul>{rateEntries.map(([model, rate]) => <li key={model}>
            <strong>{model}:</strong> {money(rate.input)} entrada · {money(rate.output)} saída · {rate.source}
          </li>)}</ul> : <p>Nenhuma tarifa verificada foi configurada para a telemetria real.</p>}
        </details>
      </section>
    </>}
  </section>;
}
