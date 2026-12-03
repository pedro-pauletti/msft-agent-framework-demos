"use client";

import { useRenderTool } from "@copilotkit/react-core/v2";
import { ArrowDownRight, BookOpen, ChevronDown, FileText, MapPin, PackageCheck, Truck } from "lucide-react";
import type { ReactNode } from "react";
import { z } from "zod";

const orderParameters = z.object({ codigo: z.string().trim().min(1) });
const policyParameters = z.object({ pergunta: z.string() });
const orderResult = z.union([
  z.object({ status: z.literal("Pedido fictício não encontrado") }),
  z.object({ item: z.string(), status: z.string(), previsao: z.string(), ultimo_evento: z.string() }),
]);
const policyResult = z.array(z.object({ fonte: z.string(), trecho: z.string() }));

function decodeResult<T>(result: string, schema: z.ZodType<T>): T | undefined {
  let value: unknown;
  try {
    value = JSON.parse(result);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return undefined;
  }
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

function ToolCard({ kind, title, detail, badge, children }: {
  kind: "order" | "policy"; title: string; detail?: string; badge?: ReactNode; children?: ReactNode;
}) {
  const Icon = kind === "order" ? Truck : BookOpen;
  return <section className={`tool-card tool-card-${kind}`} aria-label={title}>
    <header className="tool-card-head">
      <span className="tool-card-icon"><Icon size={20} aria-hidden="true" /></span>
      <div><h3>{title}</h3>{detail && <p>{detail}</p>}</div>
      {badge}
    </header>
    {children}
  </section>;
}

function ToolNotice({ kind, pending, children }: { kind: "order" | "policy"; pending?: boolean; children: ReactNode }) {
  return <ToolCard kind={kind} title={kind === "order" ? "Rastreio de pedidos" : "Fontes consultadas"}>
    <p className="tool-card-notice" role={pending ? "status" : undefined}>{children}</p>
  </ToolCard>;
}

function DraftButton({ onClick }: { onClick: () => void }) {
  return <button type="button" className="text-button tool-card-action" onClick={onClick}>
    <ArrowDownRight size={15} aria-hidden="true" /> Perguntar no chat
  </button>;
}

function OrderCard({ result, codigo, onDraft }: { result: string; codigo?: string; onDraft: (value: string) => void }) {
  const order = decodeResult(result, orderResult);
  if (!order) return <ToolNotice kind="order">Não foi possível ler o retorno do rastreio.</ToolNotice>;
  if (!("item" in order)) return <ToolNotice kind="order">{codigo ? `${codigo} · ` : ""}{order.status}.</ToolNotice>;
  const delivered = order.status === "Entregue";

  return <ToolCard kind="order" title={codigo ? `Pedido ${codigo}` : "Pedido consultado"} detail={order.item}
    badge={<span className={`tool-card-badge${delivered ? " is-delivered" : ""}`}>
      {delivered ? <PackageCheck size={14} aria-hidden="true" /> : <Truck size={14} aria-hidden="true" />}
      {order.status}
    </span>}>
    <div className="tool-card-body">
      {!delivered && <dl className="tool-card-eta"><dt>Previsão</dt><dd>{order.previsao}</dd></dl>}
      <details className="tool-card-disclosure">
        <summary><MapPin size={16} aria-hidden="true" /><span>Última movimentação</span><ChevronDown size={16} aria-hidden="true" /></summary>
        <p className="tool-card-excerpt">{order.ultimo_evento}</p>
      </details>
      {codigo && <DraftButton onClick={() => onDraft(delivered
        ? `O que devo fazer se não encontrar a entrega do pedido ${codigo}?`
        : `Com base na última atualização do pedido ${codigo}, devo remarcar a instalação?`)} />}
    </div>
  </ToolCard>;
}

function PolicyCard({ result, onDraft }: { result: string; onDraft: (value: string) => void }) {
  const sources = decodeResult(result, policyResult);
  if (!sources) return <ToolNotice kind="policy">Não foi possível ler o retorno da consulta ao manual.</ToolNotice>;
  if (!sources.length) return <ToolNotice kind="policy">O manual não retornou trechos para esta consulta.</ToolNotice>;

  return <ToolCard kind="policy" title="Fontes consultadas" detail="Manual de políticas internas"
    badge={<span className="tool-card-badge">{sources.length === 1 ? "1 fonte" : `${sources.length} fontes`}</span>}>
    <div className="tool-card-body">
      {sources.map(({ fonte, trecho }) => {
        const heading = /^#\s+([^\r\n]+)\r?\n+/.exec(trecho);
        return <details className="tool-card-disclosure" key={fonte}>
          <summary>
            <FileText size={16} aria-hidden="true" />
            <span>{heading?.[1] ?? fonte}{heading && <code>{fonte}</code>}</span>
            <ChevronDown size={16} aria-hidden="true" />
          </summary>
          <blockquote className="tool-card-excerpt">{heading ? trecho.slice(heading[0].length) : trecho}</blockquote>
          <DraftButton onClick={() => onDraft(`Com base em ${fonte}, quais regras e exceções se aplicam a este caso?`)} />
        </details>;
      })}
    </div>
  </ToolCard>;
}

export function OrderToolRenderer({ onDraft }: { onDraft: (value: string) => void }) {
  useRenderTool({
    name: "consultar_pedido",
    parameters: orderParameters,
    render: ({ status, parameters, result }) => {
      if (status !== "complete") return <ToolNotice kind="order" pending>Consultando o registro de logística…</ToolNotice>;
      const args = orderParameters.safeParse(parameters);
      return <OrderCard result={result} codigo={args.data?.codigo.toUpperCase()} onDraft={onDraft} />;
    },
  }, []);
  return null;
}

export function PolicyToolRenderer({ onDraft }: { onDraft: (value: string) => void }) {
  useRenderTool({
    name: "consultar_politica",
    parameters: policyParameters,
    render: ({ status, result }) => status === "complete"
      ? <PolicyCard result={result} onDraft={onDraft} />
      : <ToolNotice kind="policy" pending>Buscando evidências no manual…</ToolNotice>,
  }, []);
  return null;
}
