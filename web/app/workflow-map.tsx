"use client";

import {
  Background, BackgroundVariant, BaseEdge, Controls, Handle, MarkerType, Position, ReactFlow, getBezierPath, getSmoothStepPath,
  type Edge, type EdgeProps, type Node, type NodeProps,
} from "@xyflow/react";
import {
  Activity, Bot, BrainCircuit, Check, ChevronRight, Circle, Clock3, Cpu, Database, FilePenLine,
  Fingerprint, GitFork, KeyRound, Layers3, ListChecks, Megaphone, PackageCheck, Receipt, Route, Search, ShieldCheck, Sparkles, Timer, Wrench, X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { elapsed, workflowPattern, type Demo, type Entry, type NodeStatus, type Span } from "./demo-model";

const descriptions: Record<string, [string, string, LucideIcon]> = {
  triagem: ["Triagem", "Classifica o chamado", GitFork],
  redacao: ["Redação", "Prepara uma proposta", FilePenLine],
  revisao: ["Revisão de qualidade", "Confere compromissos", ShieldCheck],
  aprovacao: ["Decisão humana", "Aprovar ou rejeitar", Fingerprint],
  Entrada: ["Distribuição", "Replica a solicitação", GitFork],
  financas: ["Finanças", "Custo e condições", Receipt],
  conformidade: ["Conformidade", "Regras de homologação", ShieldCheck],
  Agregação: ["Agregação", "Reúne os pareceres", Layers3],
  Moderador: ["Moderador", "Escolhe quem fala", Route],
  comunicacao: ["Comunicação", "Mensagem e audiência", Megaphone],
  operacoes: ["Operações", "Dependências e prazo", PackageCheck],
  acessos: ["TI · Acessos", "Solicitação e perfil", KeyRound],
  despesas: ["Finanças · Despesas", "Prazo e comprovantes", Receipt],
  Gerente: ["Gerente de caso", "Delega e replaneja", BrainCircuit],
  pesquisa: ["Pesquisa", "Definições e evidências", Search],
  Agente: ["Agente", "Runtime do harness", Bot],
  Modelo: ["Modelo", "Inferência e streaming", Cpu],
  Histórico: ["Histórico", "Turnos da conversa", Database],
  Contexto: ["Contexto", "Composição de dados", Layers3],
  Modo: ["Modo", "Plano ou execução", Route],
  Todos: ["Tarefas", "Plano e progresso", ListChecks],
  Skills: ["Skills", "Procedimentos", Sparkles],
  Ferramentas: ["Ferramentas", "Chamadas tipadas", Wrench],
  Aprovação: ["Aprovação", "Política de execução", ShieldCheck],
  Memória: ["Memória", "Anotações da sessão", Database],
  Compactação: ["Compactação", "Limite de contexto", Layers3],
  OpenTelemetry: ["OpenTelemetry", "Spans e métricas", Activity],
};

const statuses = {
  running: { label: "Em execução", icon: Activity },
  pending: { label: "Aguardando", icon: Clock3 },
  done: { label: "Concluído", icon: Check },
  failed: { label: "Falhou", icon: X },
  cancelled: { label: "Cancelado", icon: X },
  idle: { label: "Não observado", icon: Circle },
};

type StageStatus = NodeStatus | "idle";
type Stage = Node<{
  label: string;
  description: string;
  icon: LucideIcon;
  status: StageStatus;
  totalMs?: number;
  focused: boolean;
  select: (id: string) => void;
}, "stage">;
type Signal = Edge<{ observed: boolean; pulse: number | undefined; curve?: boolean; alternate?: boolean }, "signal">;

function StageCard({ id, data }: NodeProps<Stage>) {
  const { focused, select, status, icon: Icon } = data;
  const StateIcon = statuses[status].icon;
  return <>
    <Handle type="target" position={Position.Left} id="input" />
    <Handle type="source" position={Position.Right} id="output" />
    <Handle type="source" position={Position.Left} id="left-out" />
    <Handle type="target" position={Position.Right} id="right-in" />
    <Handle type="target" position={Position.Top} id="top-in" />
    <Handle type="source" position={Position.Top} id="top-out" />
    <Handle type="target" position={Position.Bottom} id="return-in" />
    <Handle type="source" position={Position.Bottom} id="return-out" />
    <button className={`flow-card nodrag nopan is-${status}`} type="button" onClick={() => select(id)} aria-pressed={focused}>
      <span className="flow-card-top">
        <span className="flow-node-icon"><Icon size={17} aria-hidden="true" /></span>
        <span><strong>{data.label}</strong><small>{data.description}</small></span>
      </span>
      <span className="flow-card-bottom">
        <span className="flow-node-status"><StateIcon size={12} aria-hidden="true" />{statuses[status].label}</span>
        {data.totalMs !== undefined && <span className="flow-duration">{elapsed(data.totalMs)}</span>}
      </span>
    </button>
  </>;
}

function SignalEdge(props: EdgeProps<Signal>) {
  const coordinates = {
    sourceX: props.sourceX, sourceY: props.sourceY, sourcePosition: props.sourcePosition,
    targetX: props.targetX, targetY: props.targetY, targetPosition: props.targetPosition,
  };
  const [path] = props.data?.curve
    ? getBezierPath({ ...coordinates, curvature: 0.33 })
    : getSmoothStepPath({ ...coordinates, borderRadius: 16, offset: 22 });
  return <>
    <BaseEdge id={props.id} path={path} markerEnd={props.markerEnd} className={props.data?.observed ? "flow-edge-observed" : undefined}
      style={{ stroke: props.data?.observed ? "var(--flow-accent, var(--cobalt))" : "var(--flow-wire)",
        strokeWidth: props.data?.observed ? 2 : 1.4,
        strokeDasharray: props.data?.alternate && !props.data?.observed ? "4 4" : undefined }} />
    {props.data?.pulse !== undefined && <path key={props.data.pulse} className="flow-signal" d={path} aria-hidden="true" />}
  </>;
}

const nodeTypes = { stage: StageCard };
const edgeTypes = { signal: SignalEdge };
const fit = { padding: 0.1, maxZoom: 1.08 };
const nodeSize = { width: 171, height: 79 };
const ports = [
  { id: "input", type: "target", position: Position.Left, x: -3, y: 36 },
  { id: "output", type: "source", position: Position.Right, x: 168, y: 36 },
  { id: "left-out", type: "source", position: Position.Left, x: -3, y: 36 },
  { id: "right-in", type: "target", position: Position.Right, x: 168, y: 36 },
  { id: "top-in", type: "target", position: Position.Top, x: 82, y: -3 },
  { id: "top-out", type: "source", position: Position.Top, x: 82, y: -3 },
  { id: "return-in", type: "target", position: Position.Bottom, x: 82, y: 76 },
  { id: "return-out", type: "source", position: Position.Bottom, x: 82, y: 76 },
] satisfies NonNullable<Stage["handles"]>;
const handles = ports.map((handle) => ({ ...handle, width: 7, height: 7 }));

function position(demo: Demo, id: string, index: number, compact: boolean) {
  if (demo.id === "sequential") return compact
    ? { x: [0, 205, 205, 0][index], y: index < 2 ? 0 : 110 }
    : { x: index * 205, y: 30 };
  if (demo.id === "concurrent") {
    if (compact) {
      if (id === "Entrada") return { x: 0, y: 56 };
      if (id === "Agregação") return { x: 0, y: 184 };
      return { x: 224, y: (index - 1) * 112 };
    }
    if (id === "Entrada") return { x: 0, y: 110 };
    if (id === "Agregação") return { x: 528, y: 110 };
    return { x: 264, y: (index - 1) * 110 };
  }
  if (demo.id === "harness") {
    const positions: Record<string, [number, number]> = {
      Agente: [0, 164], Modelo: [240, 0], Histórico: [240, 110], Contexto: [240, 220],
      Ferramentas: [240, 330], OpenTelemetry: [240, 440], Compactação: [480, 60],
      Modo: [480, 170], Todos: [720, 170], Skills: [480, 280], Memória: [720, 280], Aprovação: [480, 390],
    };
    const [x, y] = positions[id] ?? [0, 0];
    return compact ? { x: Math.min(x, 460) / 1.21, y: y + (x >= 720 ? 310 : 0) } : { x, y };
  }
  if (demo.id === "group") return {
    x: index === 0 ? (compact ? 102 : 156) : index === 1 ? 0 : (compact ? 204 : 312),
    y: index === 0 ? 0 : 155,
  };
  if (demo.id === "magentic") {
    if (compact) return { x: index === 0 ? 0 : 207, y: index === 0 ? 136 : index === 1 ? 0 : 272 };
    return { x: index === 0 ? 238 : index === 1 ? 0 : 476, y: index === 0 ? 115 : 10 };
  }
  return { x: index === 0 ? 0 : compact ? 220 : 405, y: index === 0 ? 72 : (index - 1) * 140 };
}

function patternPorts(id: string, start: string, end: string, compact: boolean): [string, string] | undefined {
  if (id === "group") {
    if (start === "Moderador") return [end === "comunicacao" ? "left-out" : "output", "top-in"];
    return ["top-out", "return-in"];
  }
  if (id === "magentic") {
    if (start === "Gerente") return compact && end === "redacao" ? ["return-out", "top-in"] : ["top-out", "return-in"];
    if (compact) return [start === "pesquisa" ? "return-out" : "top-out", "right-in"];
    return ["return-out", start === "pesquisa" ? "input" : "right-in"];
  }
}

export function WorkflowMap({ demo, entries, spans, selected, replay, tone, onSelect, onLive }: {
  demo: Demo;
  entries: Entry[];
  spans: Span[];
  selected: string | null;
  replay: boolean;
  tone: NodeStatus | "idle";
  onSelect: (id: string) => void;
  onLive: () => void;
}) {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 1050px)");
    const update = () => setCompact(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const byNode = new Map<string, NodeStatus>();
  const observed = new Map<string, number>();
  const durations = new Map<string, number>();
  for (const entry of entries) {
    if (entry.node && entry.status) byNode.set(entry.node, entry.status);
    if (entry.edge) observed.set(entry.edge, entry.id);
  }
  for (const span of spans) {
    if (!span.node || span.endMs === undefined) continue;
    if (span.name.startsWith("executor.process") || span.operation === "invoke_agent" || demo.id === "harness") {
      durations.set(span.node, span.endMs - span.startMs);
    }
  }
  const nodes: Stage[] = (demo.nodes ?? []).map((id, index) => {
    const [label, description, icon] = descriptions[id] ?? [id, "Etapa do workflow", Bot];
    const observed = byNode.get(id) ?? "idle";
    const status = !replay && observed === "running" && (tone === "failed" || tone === "cancelled") ? "cancelled" : observed;
    return {
      id, type: "stage", position: position(demo, id, index, compact), ...nodeSize, handles,
      data: { label, description, icon, status, totalMs: replay ? undefined : durations.get(id),
        focused: selected === id, select: onSelect },
    };
  });
  const x = new Map(nodes.map((node) => [node.id, node.position.x]));
  const edges: Signal[] = (demo.edges ?? []).map(([start, end]) => {
    const id = `${start}:${end}`;
    const pulse = observed.get(id);
    const returning = (x.get(start) ?? 0) > (x.get(end) ?? 0);
    const vertical = compact && demo.id === "sequential" && x.get(start) === x.get(end);
    const separatedReturn = returning && demo.id !== "sequential";
    const [sourceHandle, targetHandle] = patternPorts(demo.id, start, end, compact) ?? [
      vertical || separatedReturn ? "return-out" : returning ? "left-out" : "output",
      vertical ? "top-in" : separatedReturn ? "return-in" : returning ? "right-in" : "input",
    ];
    return {
      id, type: "signal", source: start, target: end, sourceHandle, targetHandle,
      markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14,
        color: pulse === undefined ? "var(--flow-wire)" : "var(--flow-accent, var(--cobalt))" },
      data: { observed: pulse !== undefined, pulse: replay ? undefined : pulse,
        curve: demo.id === "magentic", alternate: demo.id === "handoff" ? returning : demo.id === "magentic" && end === "Gerente" },
    };
  });
  const seen = nodes.filter(({ data }) => data.status !== "idle").length;
  const pattern = workflowPattern(demo.id);
  return <section className={`flow-panel flow-pattern-${demo.id}`} aria-label="Mapa de execução">
    <header className="surface-header">
      <div className="surface-title">
        <GitFork size={17} aria-hidden="true" /><h2>{demo.id === "harness" ? "Mapa do harness" : "Mapa de execução"}</h2>
        {pattern && <span className="pattern-label">{pattern.name}</span>}
      </div>
      <div className="flow-header-actions">
        <span>{seen} / {nodes.length} observados</span>
        {replay ? <button className="button compact" type="button" onClick={onLive}><Timer size={14} /> Voltar ao vivo</button>
          : <span className="live-tag"><span /> Ao vivo</span>}
      </div>
    </header>
    {pattern && <p className="flow-caption">{pattern.caption}</p>}
    <div className={`flow-canvas ${demo.id === "harness" ? "harness-map" : demo.id === "sequential" ? "short-map" : ""}`}>
      <ReactFlow key={compact ? "compact" : "wide"} nodes={nodes} edges={edges} fitView fitViewOptions={fit} minZoom={0.28} maxZoom={1.6}
        nodeTypes={nodeTypes} edgeTypes={edgeTypes} nodesDraggable={false} nodesConnectable={false}
        nodesFocusable={false} elementsSelectable={false} edgesFocusable={false} zoomOnScroll={false}
        onPaneClick={() => { if (selected) onSelect(selected); }}>
        <Background variant={BackgroundVariant.Dots} gap={18} size={1} />
        <Controls showInteractive={false} aria-label="Zoom do mapa" />
      </ReactFlow>
    </div>
    <footer className="flow-footer">
      <span><Circle size={11} /> Não observado</span><span className="legend-running"><Activity size={12} /> Em execução</span>
      <span className="legend-pending"><Clock3 size={12} /> Aguardando</span><span className="legend-done"><Check size={12} /> Concluído</span>
      <span className="flow-hint"><ChevronRight size={13} /> Selecione um nó para filtrar os traces</span>
    </footer>
  </section>;
}
