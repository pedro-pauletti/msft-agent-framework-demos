"use client";

import {
  Activity, Bot, ChevronDown, ChevronRight, CircleAlert, Copy, Cpu, Database, GitFork, ListFilter,
  Network, Radio, Timer, Wrench, X, type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { count, elapsed, number, object, text, type Detail, type Entry, type Span } from "./demo-model";

type TraceTab = "Spans" | "Eventos" | "Metadados";
type RunTone = "idle" | "running" | "pending" | "done" | "failed" | "cancelled";
type TraceRow = { span: Span; depth: number; hasChildren: boolean };

function classify(span: Span): [LucideIcon, string] {
  if (span.tool || span.operation === "execute_tool") return [Wrench, "tool"];
  if (["chat", "generate_content", "responses", "text_completion"].includes(span.operation)) return [Cpu, "model"];
  if (span.operation === "invoke_agent") return [Bot, "agent"];
  if (/history|memory|compaction/i.test(span.name)) return [Database, "memory"];
  if (/workflow|executor|message.send|edge_group/i.test(span.name)) return [GitFork, "workflow"];
  return [Activity, "other"];
}

function traceRows(spans: Span[], node: string | null, folded: Set<string>): TraceRow[] {
  const sorted = [...spans].sort((a, b) => a.startMs - b.startMs || a.id.localeCompare(b.id));
  const byId = new Map(sorted.map((span) => [span.id, span]));
  const matching = new Set<string>();
  if (node) {
    for (const span of sorted) {
      if (span.node !== node) continue;
      let candidate: Span | undefined = span;
      while (candidate && !matching.has(candidate.id)) {
        matching.add(candidate.id);
        candidate = candidate.parent ? byId.get(candidate.parent) : undefined;
      }
    }
  }
  const visible = sorted.filter((span) => !node || matching.has(span.id));
  const visibleIds = new Set(visible.map((span) => span.id));
  const roots: Span[] = [];
  const children = new Map<string, Span[]>();
  for (const span of visible) {
    if (span.parent && visibleIds.has(span.parent) && span.parent !== span.id) {
      const branch = children.get(span.parent) ?? [];
      branch.push(span);
      children.set(span.parent, branch);
    } else roots.push(span);
  }
  const rows: TraceRow[] = [];
  const visited = new Set<string>();
  function walk(span: Span, depth: number) {
    if (visited.has(span.id)) return;
    visited.add(span.id);
    const branch = children.get(span.id) ?? [];
    rows.push({ span, depth, hasChildren: branch.length > 0 });
    if (!folded.has(span.id)) branch.forEach((child) => walk(child, depth + 1));
  }
  roots.forEach((span) => walk(span, 0));
  return rows;
}

function tickScale(end: number) {
  const step = Math.pow(10, Math.floor(Math.log10(Math.max(100, end))));
  return Math.max(step, Math.ceil(end / (step / 2)) * (step / 2));
}

export function TraceInspector({ spans, entries, tone, status, start, summary, runId, threadId, beganAt, nodeFilter, cursor, onFilterClear, onReplay }: {
  spans: Span[];
  entries: Entry[];
  tone: RunTone;
  status: string;
  start: Detail;
  summary: Detail;
  runId: string;
  threadId: string;
  beganAt: number | null;
  nodeFilter: string | null;
  cursor: number | null;
  onFilterClear: () => void;
  onReplay?: (id: number) => void;
}) {
  const [tab, setTab] = useState<TraceTab>("Spans");
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const [selection, setSelection] = useState("");
  const [clock, setClock] = useState(0);
  const [copyStatus, setCopyStatus] = useState("");
  const actualMs = number(summary.ms);
  const usage = object(summary.usage);
  const rows = useMemo(() => traceRows(spans, nodeFilter, folded), [spans, nodeFilter, folded]);
  const visibleEvents = nodeFilter ? entries.filter((entry) => entry.node === nodeFilter) : entries;
  const selected = rows.find(({ span }) => span.id === selection)?.span;
  useEffect(() => {
    if (tone !== "running" || beganAt === null) return;
    const update = () => setClock(Math.max(0, performance.now() - beganAt));
    update();
    const handle = window.setInterval(update, 160);
    return () => window.clearInterval(handle);
  }, [beganAt, tone]);

  const end = Math.max(0, actualMs ?? 0, ...spans.map((span) => span.endMs ?? span.startMs),
    tone === "running" ? clock : 0);
  const scale = tickScale(end);
  const meta = [
    ["Trace ID", text(start.traceId)], ["Run ID", runId], ["Thread ID", threadId],
    ["Run ID remoto", text(summary.providerRunId)], ["Agente", text(start.agent)],
    ["Versão", text(start.version)], ["Sessão Voice Live", text(start.voiceSessionId)],
    ["Origem", text(start.target, "MAF local")], ["Modelo", text(summary.model || start.model)],
  ];

  function toggle(id: string) {
    setFolded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); setCopyStatus("Identificador copiado."); }
    catch { setCopyStatus("Não foi possível acessar a área de transferência."); }
  }

  return <aside className="inspector" aria-label="Inspetor de traces">
    <header className="inspector-head">
      <div className="surface-title"><Activity size={18} aria-hidden="true" /><h2>Inspetor de traces</h2></div>
      <span className={`run-state is-${tone}`} role="status"><i />{status}</span>
    </header>
    <div className="run-metrics">
      <div><span><Timer size={12} /> Duração</span><strong>{elapsed(actualMs ?? (tone === "running" ? clock : undefined))}</strong></div>
      <div><span>Entrada</span><strong>{count(usage.input_tokens)}</strong><small>tokens</small></div>
      <div><span>Saída</span><strong>{count(usage.output_tokens)}</strong><small>tokens</small></div>
    </div>
    <nav className="trace-tabs" aria-label="Exibição de telemetria">
      {(["Spans", "Eventos", "Metadados"] as const).map((value) =>
        <button key={value} type="button" aria-pressed={tab === value} onClick={() => setTab(value)}>
          {value}{value === "Spans" && !!spans.length && <span>{spans.length}</span>}
        </button>)}
    </nav>
    {nodeFilter && tab !== "Metadados" && <div className="trace-filter">
      <ListFilter size={14} /> <span>Etapa: {nodeFilter}</span>
      <button type="button" className="icon-button" aria-label="Limpar filtro de etapa" onClick={onFilterClear}><X size={14} /></button>
    </div>}
    {tab === "Spans" && rows.length === 0 && <div className="trace-empty">
      <span className="trace-empty-icon"><Network size={20} /></span>
      <strong>{nodeFilter ? "Nenhum span desta etapa" : runId ? "Aguardando spans" : "Pronto para inspecionar"}</strong>
      <p>{nodeFilter ? "Selecione outra etapa ou limpe o filtro." : runId
        ? "Nem todo destino remoto expõe spans internos. Confira também os eventos e metadados." :
        "Execute um caso para acompanhar agentes, chamadas ao modelo e ferramentas na linha do tempo."}</p>
    </div>}
    {tab === "Spans" && rows.length > 0 && <>
      <div className="waterfall-scale"><span>Operação</span>
        <span className="waterfall-ticks"><span>0</span><span>{elapsed(scale / 2)}</span><span>{elapsed(scale)}</span></span>
      </div>
      <div className="trace-rows" aria-label="Árvore e linha do tempo dos spans">
        {rows.map(({ span, depth, hasChildren }) => {
          const [Icon, kind] = classify(span);
          const observedEnd = span.endMs ?? (tone === "running" ? Math.max(span.startMs, clock) : span.startMs);
          const duration = Math.max(0, observedEnd - span.startMs);
          return <div key={span.id} className={`trace-row trace-${kind} ${span.status === "ERROR" ? "has-error" : ""} ${span.id === selection ? "is-selected" : ""}`}>
            <div className="span-name" style={{ paddingInlineStart: Math.min(depth, 4) * 10 + 3 }}>
              {hasChildren ? <button className="span-fold" type="button" aria-expanded={!folded.has(span.id)}
                aria-label={`${folded.has(span.id) ? "Expandir" : "Recolher"} ${span.name}`} onClick={() => toggle(span.id)}>
                {folded.has(span.id) ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
              </button> : <span className="span-fold-gap" />}
              <button type="button" className="span-select" onClick={() => setSelection((id) => id === span.id ? "" : span.id)}
                aria-pressed={span.id === selection} title={span.name}>
                <Icon size={14} aria-hidden="true" /><span>{span.name}</span>
              </button>
            </div>
            <button type="button" aria-label={`${span.name}: ${span.endMs === undefined ? "sem fim reportado" : elapsed(duration)}`}
              className="span-waterfall" onClick={() => setSelection(span.id)}>
              <span className={`span-bar ${span.endMs === undefined && tone === "running" ? "is-live" : ""}`}
                style={{ transform: `translateX(${Math.min(99, span.startMs / scale * 100)}%) scaleX(${Math.max(.01, duration / scale)})` }} />
            </button>
          </div>;
        })}
      </div>
      {selected && <div className="span-detail">
        <strong>{selected.name}</strong>
        <dl>
          <dt>Duração</dt><dd>{elapsed(selected.endMs === undefined ? undefined : selected.endMs - selected.startMs)}</dd>
          <dt>Início</dt><dd>{elapsed(selected.startMs)}</dd>
          <dt>Status</dt><dd>{selected.status === "ERROR" ? "Erro" : selected.endMs !== undefined ? "Concluído" : "Sem fim reportado"}</dd>
          {selected.usage && <><dt>Tokens entrada / saída</dt><dd>{count(selected.usage.input_tokens)} / {count(selected.usage.output_tokens)}</dd></>}
          <dt>Span ID</dt><dd><code>{selected.id}</code></dd>
          {selected.parent && <><dt>Span pai</dt><dd><code>{selected.parent}</code></dd></>}
        </dl>
      </div>}
    </>}
    {tab === "Eventos" && <div className="trace-events">
      {!visibleEvents.length && <p className="muted">Nenhum evento para exibir.</p>}
      {visibleEvents.map((entry) => {
        const content = <>
          {entry.status === "failed" ? <CircleAlert size={14} /> : entry.kind === "route" ? <GitFork size={14} /> : entry.kind === "tool" ? <Wrench size={14} /> : <Radio size={14} />}
          <span>{entry.label}</span><time>{new Date(entry.at).toLocaleTimeString("pt-BR")}</time>
        </>;
        return onReplay ? <button key={entry.id} type="button" className="event-row" aria-pressed={cursor === entry.id}
          onClick={() => onReplay(entry.id)}>{content}</button> : <div key={entry.id} className="event-row">{content}</div>;
      })}
    </div>}
    {tab === "Metadados" && <dl className="trace-meta">
      {meta.map(([label, value]) => <div key={label}>
        <dt>{label}</dt><dd>{label.includes("ID") ? <code>{value || "—"}</code> : value || "—"}
          {value && label.includes("ID") && <button className="icon-button" type="button" aria-label={`Copiar ${label}`} onClick={() => void copy(value)}><Copy size={13} /></button>}</dd>
      </div>)}
      <div><dt>Tokens lidos do cache</dt><dd>{count(usage["cache_read.input_tokens"])}</dd></div>
      <div><dt>Spans omitidos pelo limite</dt><dd>{count(summary.droppedSpans)}</dd></div>
    </dl>}
    <span className="sr-only" role="status">{copyStatus}</span>
    <footer className="inspector-footer"><span className="protocol-dot" /> AG-UI · OpenTelemetry</footer>
  </aside>;
}
