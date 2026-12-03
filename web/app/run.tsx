"use client";

import { CopilotChatConfigurationProvider, CopilotChatView, CopilotKitStyles, useAgent, useCopilotKit } from "@copilotkit/react-core/v2";
import { ArrowDownRight, ArrowUpRight, Check, CircleAlert, ClipboardCheck, MessagesSquare, Radio, Wrench, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { harnessNode, nodeName, number, object, text, type Demo, type Detail, type Entry, type NodeStatus, type Span } from "./demo-model";
import { OrderToolRenderer, PolicyToolRenderer } from "./tool-cards";
import { TraceInspector } from "./trace-inspector";
import { VoicePanel, type VoiceTurn } from "./voice";
import { DemoIcon } from "./visuals";
import { WorkflowMap } from "./workflow-map";

type Pending = { id: string; reason: string; message?: string; metadata?: Detail };
type Tone = NodeStatus | "idle";

const labels = {
  chatInputPlaceholder: "Escreva sua mensagem…",
  chatInputToolbarSendButtonLabel: "Enviar mensagem",
  chatInputToolbarStopButtonLabel: "Parar execução",
  chatInputToolbarAddButtonLabel: "Adicionar",
  chatScrollToBottomLabel: "Ir para a última mensagem",
  chatDisclaimerText: "Dados fictícios. Nenhuma solicitação é enviada à operação.",
  assistantMessageToolbarCopyMessageLabel: "Copiar resposta",
  assistantMessageToolbarCopyCodeLabel: "Copiar código",
  userMessageToolbarCopyMessageLabel: "Copiar mensagem",
};

const scenarioLabels: Record<string, [string, string]> = {
  chat: ["Planejar o primeiro dia remoto", "Preparar a primeira reunião"],
  tools: ["Investigar entrega não localizada", "Verificar status antes da instalação"],
  rag: ["Consultar o prazo de reembolso", "Verificar a falta de comprovante"],
  skills: ["Preparar um evento híbrido", "Conferir o áudio remoto"],
  uaml: ["Solicitar dados de atendimento", "Pedir uma alternativa agregada"],
  sequential: ["Revisar um aviso de instabilidade", "Preparar uma atualização de serviço"],
  concurrent: ["Avaliar uma proposta de treinamento", "Revisar a troca de fornecedor"],
  group: ["Planejar um lançamento em fases", "Definir como ampliar um piloto"],
  handoff: ["Encaminhar para TI · Acessos", "Encaminhar para Finanças · Despesas"],
  magentic: ["Investigar a diferença no painel", "Conciliar números de fusos diferentes"],
  harness: ["Preparar o workshop interno", "Planejar um workshop híbrido"],
  hosted: ["Consultar o rastreio no Foundry", "Conferir onde foi entregue"],
};

function spanNode(name: string, operation: string, tool: string, payload: Detail, harness: boolean) {
  if (harness) {
    if (tool) return harnessNode(tool);
    if (/compaction/i.test(name)) return "Compactação";
    if (/history/i.test(name)) return "Histórico";
    if (/context/i.test(name)) return "Contexto";
    if (["chat", "generate_content", "responses", "text_completion"].includes(operation)) return "Modelo";
    if (operation === "invoke_agent") return "Agente";
  }
  const executor = text(payload.executor) || text(payload.agent);
  return executor ? nodeName(executor) : undefined;
}

export function RunDemo({ demo, agentId, threadId, show, children }: {
  demo: Demo; agentId: string; threadId: string; show: boolean; children: ReactNode;
}) {
  const { agent, isReady } = useAgent({ agentId: threadId, threadId, runtimeAgentId: agentId });
  const { copilotkit } = useCopilotKit();
  const [input, setInput] = useState("");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [spanIndex, setSpanIndex] = useState<Record<string, Span>>({});
  const [start, setStart] = useState<Detail>({});
  const [summary, setSummary] = useState<Detail>({});
  const [status, setStatus] = useState("Pronto");
  const [tone, setTone] = useState<Tone>("idle");
  const [beganAt, setBeganAt] = useState<number | null>(null);
  const [runId, setRunId] = useState("");
  const [pending, setPending] = useState<Pending[]>([]);
  const [textReply, setTextReply] = useState("");
  const [cursor, setCursor] = useState<number | null>(null);
  const [nodeFilter, setNodeFilter] = useState<string | null>(null);
  const [mediaKey, setMediaKey] = useState("");
  const [voiceReady, setVoiceReady] = useState(false);
  const [transcripts, setTranscripts] = useState<VoiceTurn[]>([]);
  const [stageText, setStageText] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const occupied = useRef(false);
  const continued = useRef(false);
  const cancelled = useRef(false);
  const streamError = useRef(false);
  const sequence = useRef(0);
  const composerDock = useRef<HTMLDivElement>(null);
  const voice = demo.id === "voice";
  const harness = demo.id === "harness";
  const toolCards = demo.id === "tools" || demo.id === "rag";

  const draftQuestion = useCallback((value: string) => {
    setInput((old) => old.trim() ? `${old.trimEnd()}\n${value}` : value);
    composerDock.current?.querySelector("textarea")?.focus();
  }, []);

  useEffect(() => {
    if (!isReady) return;
    const add = (kind: Entry["kind"], label: string, details: Partial<Entry> = {}) => {
      const event: Entry = { id: ++sequence.current, label, kind, at: Date.now(), ...details };
      setEntries((old) => [...old.slice(-599), event]);
    };
    const markSpan = (payload: Detail) => {
      const id = text(payload.id);
      const startMs = number(payload.startMs);
      if (!id || startMs === undefined) return;
      const name = text(payload.name, "span");
      const operation = text(payload.operation);
      const tool = text(payload.tool);
      const node = spanNode(name, operation, tool, payload, harness);
      const endMs = number(payload.endMs);
      const span: Span = {
        id, parent: text(payload.parent) || undefined, name, operation, tool, node, startMs, endMs,
        agent: text(payload.agent), status: text(payload.status), usage: payload.usage ? object(payload.usage) : undefined,
      };
      setSpanIndex((old) => ({ ...old, [id]: span }));
      if (node && ((harness && node !== "Agente") || (demo.id === "handoff" && operation === "invoke_agent"))) {
        add("step", endMs === undefined ? `Início · ${node}` : `Fim · ${node}`, {
          node, status: span.status === "ERROR" ? "failed" : endMs === undefined ? "running" : "done",
        });
      }
    };
    const subscription = agent.subscribe({
      onRunStartedEvent: ({ event }) => {
        streamError.current = false;
        if (!continued.current) {
          setEntries([]); setTranscripts([]); setStageText({}); setCursor(null); setNodeFilter(null);
        }
        setStart({}); setSummary({}); setSpanIndex({}); setPending([]);
        setRunId(event.runId); setBeganAt(performance.now());
        setVoiceReady(false);
        setTone("running"); setStatus(voice ? "Conectando ao Voice Live…" : "Em execução");
        add("run", continued.current ? "Execução retomada" : "Execução iniciada", harness ? { node: "Agente", status: "running" } : {});
      },
      onStepStartedEvent: ({ event }) => {
        add("step", `Início · ${event.stepName}`, {
          node: demo.id === "handoff" ? undefined : nodeName(event.stepName), status: "running",
        });
      },
      onStepFinishedEvent: ({ event }) => {
        add("step", `Fim · ${event.stepName}`, {
          node: demo.id === "handoff" ? undefined : nodeName(event.stepName), status: "done",
        });
      },
      onActivitySnapshotEvent: ({ event }) => {
        const detail = object(event.content);
        if (detail.status === "failed" && typeof detail.executor_id === "string") {
          add("step", `Falha · ${detail.executor_id}`, { node: nodeName(detail.executor_id), status: "failed" });
        }
      },
      onToolCallStartEvent: ({ event }) => {
        const name = event.toolCallName;
        if (name === "request_info") return;
        if (demo.id === "handoff" && name.startsWith("handoff_to_")) {
          add("route", `Transferência solicitada · ${name.slice(11)}`, { node: name.slice(11), status: "pending" });
        } else {
          add("tool", name, harness ? { node: harnessNode(name), status: "running" } : {});
        }
      },
      onCustomEvent: ({ event }) => {
        if (event.name !== "zava.telemetry.v1") return;
        const payload = object(event.value);
        switch (payload.kind) {
          case "start":
            setStart(payload);
            if (harness && payload.traceId) add("step", "Trace criado", { node: "OpenTelemetry", status: "done" });
            break;
          case "span_started":
          case "span": markSpan(payload); break;
          case "summary": setSummary(payload); break;
          case "edge":
            if (typeof payload.source === "string" && typeof payload.target === "string") {
              const from = nodeName(payload.source), to = nodeName(payload.target);
              add("route", `${from} → ${to}`, { node: to, edge: `${from}:${to}` });
            }
            break;
          case "stageText": {
            const { participant, delta } = payload;
            if (typeof participant === "string" && typeof delta === "string") {
              setStageText((old) => ({ ...old, [participant]: (old[participant] ?? "") + delta }));
            }
            break;
          }
          case "media": if (typeof payload.key === "string") setMediaKey(payload.key); break;
          case "voice":
            setStatus(text(payload.state, "Em execução"));
            if (payload.ready === true) {
              setVoiceReady(true);
              setStart((old) => ({ ...old, version: payload.version, voiceSessionId: payload.sessionId }));
              add("run", "Voice Live conectado ao agente hospedado");
            }
            break;
          case "transcript": {
            const id = text(payload.turnId);
            const speaker = payload.speaker;
            if (!id || (speaker !== "user" && speaker !== "assistant")) break;
            const fragment = text(payload.text);
            const stage = payload.stage;
            const state = stage === "done" || stage === "failed" || stage === "interrupted" || stage === "empty" ? stage : "live";
            setTranscripts((old) => {
              const prior = old.find((turn) => turn.id === id);
              const content = stage === "delta" ? (prior?.text ?? "") + fragment : fragment || prior?.text || "";
              const turn: VoiceTurn = { id, speaker, text: content, state };
              return prior ? old.map((item) => item.id === id ? turn : item) : [...old.slice(-49), turn];
            });
            break;
          }
        }
      },
      onRunFinishedEvent: ({ event }) => {
        const interrupts = event.outcome?.type === "interrupt" ? event.outcome.interrupts : [];
        setPending(interrupts);
        setTone(interrupts.length ? "pending" : "done");
        setStatus(interrupts.length ? "Aguardando decisão" : voice ? "Sessão encerrada" : "Concluído");
        add(interrupts.length ? "approval" : "run", interrupts.length ? "Pausa para entrada humana" : "Execução concluída",
          demo.id === "sequential" ? { node: "aprovacao", status: interrupts.length ? "pending" : "done" }
            : harness ? { node: "Agente", status: interrupts.length ? "pending" : "done" } : {});
        setMediaKey("");
        setVoiceReady(false);
      },
      onRunErrorEvent: ({ event }) => {
        streamError.current = true;
        setTone("failed"); setStatus(event.message);
        add("run", event.message, { status: "failed", node: harness ? "Agente" : undefined });
        setMediaKey("");
        setVoiceReady(false);
      },
      onRunFailed: () => {
        if (!cancelled.current && !streamError.current) {
          setTone("failed"); setStatus("Não foi possível concluir a execução.");
        }
        setMediaKey("");
        setVoiceReady(false);
      },
    });
    return () => { subscription.unsubscribe(); if (occupied.current) agent.abortRun(); };
  }, [agent, demo.id, harness, isReady, voice]);

  async function run(value?: string, answer?: unknown) {
    if (!isReady || occupied.current || (!voice && !pending.length && !value?.trim())) return;
    occupied.current = true;
    cancelled.current = false;
    streamError.current = false;
    setSubmitting(true);
    setTone("running"); setStatus("Conectando…");
    continued.current = pending.length > 0;
    if (value?.trim()) {
      agent.addMessage({ id: crypto.randomUUID(), role: "user", content: value.trim() });
      setInput("");
    }
    try {
      await copilotkit.runAgent({
        agent,
        ...(pending.length ? {
          resume: pending.map(({ id }) => ({ interruptId: id, status: "resolved" as const, payload: answer })),
        } : {}),
      });
    } catch (error) {
      if (!cancelled.current && !streamError.current) {
        setTone("failed"); setStatus(error instanceof Error ? error.message : "Não foi possível iniciar a execução.");
      }
    } finally {
      occupied.current = false;
      setSubmitting(false);
      setTextReply("");
    }
  }

  function stop() {
    cancelled.current = true;
    agent.abortRun();
    setMediaKey("");
    setVoiceReady(false);
    setTone("cancelled"); setStatus("Cancelado no cliente");
    const id = ++sequence.current;
    setEntries((old) => [...old, { id, kind: "run", label: "Cancelado no cliente", status: "cancelled", at: Date.now() }]);
  }

  const spans = Object.values(spanIndex);
  const approval = object(object(pending[0]?.metadata?.agent_framework).data);
  const messages = agent.messages.filter((message) =>
    (message.role === "user" || message.role === "assistant") && typeof message.content === "string" && message.content,
  );
  const tools = [...new Set(entries.filter(({ kind }) => kind === "tool").map(({ label }) => label))];
  const scenario = scenarioLabels[demo.id] ?? ["Executar exemplo", "Executar outro caso"];
  const samplePrompts = [demo.prompt, demo.alternate].flatMap((prompt, index) => prompt ? [{ title: scenario[index], prompt }] : []);
  const replay = cursor !== null;
  const graphEntries = replay ? entries.filter((entry) => entry.id <= cursor) : entries;
  const visibleStages = Object.entries(stageText).filter(([name]) => !nodeFilter || nodeName(name) === nodeFilter);

  function respond(event: FormEvent) {
    event.preventDefault();
    if (textReply.trim()) void run(undefined, textReply.trim());
  }

  const approvalCard = pending.length > 0 && <div className="approval-card" role="group" aria-label="Entrada humana">
    <div className="approval-icon"><ClipboardCheck size={19} aria-hidden="true" /></div>
    <div className="approval-content">
      <strong>{text(approval.prompt, pending[0].message ?? "O workflow aguarda sua decisão.")}</strong>
      {typeof approval.draft === "string" && <p className="draft">{approval.draft}</p>}
      {demo.id === "sequential" || ["approval_required", "tool_call"].includes(pending[0].reason) ? <div className="approval-actions">
        <button className="button primary" type="button" disabled={submitting} onClick={() => void run(undefined, demo.id === "sequential" ? true : { approved: true })}>
          <Check size={15} /> Aprovar simulação
        </button>
        <button className="button" type="button" disabled={submitting} onClick={() => void run(undefined, demo.id === "sequential" ? false : { approved: false })}>
          <X size={15} /> Rejeitar
        </button>
      </div> : <form onSubmit={respond} className="approval-actions">
        <input aria-label="Resposta humana" placeholder="Informe o dado solicitado" value={textReply} onChange={(event) => setTextReply(event.target.value)} />
        <button className="button primary" disabled={submitting || !textReply.trim()}>Retomar</button>
      </form>}
    </div>
  </div>;

  return <div className="execution-layout">
    <section className="workspace">
      {!show && children}
      <div className="run-view" hidden={!show}>
        {demo.nodes && <WorkflowMap demo={demo} entries={graphEntries} spans={spans} selected={nodeFilter} replay={replay} tone={tone}
          onSelect={(id) => setNodeFilter((old) => old === id ? null : id)} onLive={() => setCursor(null)} />}
        {visibleStages.length > 0 && <details className="stage-output">
          <summary><Radio size={15} /> Saída das etapas <span>{visibleStages.length}</span></summary>
          {visibleStages.map(([name, value]) => <section key={name}><strong>{name}</strong><p>{value}</p></section>)}
        </details>}
        <section className={`chat-panel ${demo.nodes ? "chat-with-map" : ""}`} aria-label="Conversa com o agente">
          <header className="surface-header">
            <div className="surface-title"><MessagesSquare size={17} aria-hidden="true" /><h2>{voice ? "Sessão de voz" : "Conversa"}</h2></div>
            <span className="chat-transport">AG-UI <span>·</span> Streaming</span>
          </header>
          {voice ? <VoicePanel mediaKey={mediaKey} ready={voiceReady} running={submitting}
            status={tone === "failed" ? "Sessão indisponível" : status} failure={tone === "failed" ? status : undefined}
            binding={voiceReady ? [text(start.agent), text(start.version) && `v${text(start.version)}`].filter(Boolean).join(" · ") : undefined}
            turns={transcripts} disabled={!isReady || !show} onStart={() => void run()} onStop={stop} /> :
          <CopilotChatConfigurationProvider agentId={threadId} threadId={threadId} labels={labels}>
            <CopilotKitStyles />
            {demo.id === "tools" && <OrderToolRenderer onDraft={draftQuestion} />}
            {demo.id === "rag" && <PolicyToolRenderer onDraft={draftQuestion} />}
            <CopilotChatView welcomeScreen={false} messages={toolCards ? agent.messages : messages} autoScroll="pin-to-bottom"
              isRunning={submitting} inputValue={input} onInputChange={setInput}
              onSubmitMessage={(value) => { if (!pending.length) void run(value); }} onStop={stop}
              input={{ showDisclaimer: false, addMenuButton: () => null }}>
              {({ scrollView, input: composer }) => <div className="chat-body">
                {messages.length > 0 ? <div className="chat-feed">{scrollView}</div> :
                  <div className="chat-start">
                    <span className="chat-start-icon"><DemoIcon id={demo.id} size={27} /></span>
                    <h3>{isReady ? "Escolha um caso para começar" : "Conectando ao agente…"}</h3>
                    <p>Execute um exemplo abaixo ou escreva sua própria mensagem.</p>
                    <div className="prompts">
                      {samplePrompts.map(({ title, prompt }) => <button key={title} type="button" className="practice"
                        disabled={!isReady || submitting} onClick={() => void run(prompt)}>
                        <span><strong>{title}</strong><small>{prompt}</small></span><ArrowUpRight size={17} aria-hidden="true" />
                      </button>)}
                    </div>
                  </div>}
                {tools.length > 0 && <div className="tool-strip"><Wrench size={14} /> <span>Ferramentas:</span>
                  {tools.map((tool) => <code key={tool}>{tool}</code>)}</div>}
                {tone === "failed" && <div className="chat-alert" role="alert"><CircleAlert size={16} />{status}</div>}
                {approvalCard}
                {!pending.length && <div className="composer-dock" ref={composerDock}>
                  {isReady ? composer : <div className="composer-placeholder" role="status">Aguardando a conexão do CopilotKit</div>}
                  <small><ArrowDownRight size={11} /> Dados fictícios da operação · Não são enviados a clientes</small>
                </div>}
              </div>}
            </CopilotChatView>
          </CopilotChatConfigurationProvider>}
        </section>
      </div>
    </section>
    <TraceInspector key={runId || "initial"} spans={spans} entries={entries} tone={tone} status={status}
      start={start} summary={summary} runId={runId} threadId={threadId} beganAt={beganAt} nodeFilter={nodeFilter}
      cursor={cursor} onFilterClear={() => setNodeFilter(null)}
      onReplay={demo.nodes ? (id) => setCursor((old) => old === id ? null : id) : undefined} />
  </div>;
}
