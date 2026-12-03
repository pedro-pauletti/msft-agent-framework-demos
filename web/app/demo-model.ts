import demos from "../demos.json";

export type Demo = (typeof demos)[number];
export type Detail = Record<string, unknown>;
export type NodeStatus = "running" | "pending" | "done" | "failed" | "cancelled";
export type Entry = {
  id: number;
  label: string;
  at: number;
  kind: "run" | "step" | "tool" | "route" | "approval";
  node?: string;
  status?: NodeStatus;
  edge?: string;
};
export type Span = {
  id: string;
  parent?: string;
  name: string;
  operation: string;
  agent?: string;
  tool?: string;
  node?: string;
  startMs: number;
  endMs?: number;
  status?: string;
  usage?: Detail;
};
export type AgentProfile = {
  id: string;
  title: string;
  description: string;
  instructions: string;
  architecture: string[];
  demos: string[];
  example: string;
  file: string;
};
export const catalog = demos;

const workflowPatterns: Record<string, { name: string; caption: string }> = {
  sequential: { name: "Sequential", caption: "Cada etapa usa o resultado anterior; a decisão é humana." },
  concurrent: { name: "Concurrent", caption: "Distribuição em paralelo, seguida de agregação." },
  group: { name: "Group Chat", caption: "O moderador alterna os turnos no mesmo histórico." },
  handoff: { name: "Handoff", caption: "A triagem passa o controle e o contexto à fila escolhida." },
  magentic: { name: "Magentic", caption: "O gerente delega e pode replanejar ao receber evidências." },
};

export function workflowPattern(id: string) {
  return workflowPatterns[id];
}

export function object(value: unknown): Detail {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Detail : {};
}

export function text(value: unknown, fallback = ""): string {
  return typeof value === "string" && value ? value : fallback;
}

export function number(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function elapsed(ms: number | undefined): string {
  if (ms === undefined) return "—";
  if (ms >= 1000) return `${(ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} s`;
  return `${ms.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ms`;
}

export function count(value: unknown): string {
  return number(value)?.toLocaleString("pt-BR") ?? "—";
}

const aliases: Record<string, string> = {
  moderador: "Moderador", group_chat_orchestrator: "Moderador", magentic_orchestrator: "Gerente", dispatcher: "Entrada",
  aggregator: "Agregação", concurrent_dispatcher: "Entrada", concurrent_aggregator: "Agregação",
};

export function nodeName(id: string) {
  return aliases[id] ?? id;
}

export function harnessNode(tool: string) {
  if (tool.startsWith("todos_")) return "Todos";
  if (tool.startsWith("mode_")) return "Modo";
  if (tool.startsWith("file_memory_")) return "Memória";
  if (tool.includes("skill")) return "Skills";
  if (tool.includes("approv") || tool === "confirm_changes") return "Aprovação";
  return "Ferramentas";
}
