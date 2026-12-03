"use client";

import { CopilotKit } from "@copilotkit/react-core/v2";
import {
  ArrowUpRight, BookOpen, Boxes, ChevronRight, CirclePlay, CodeXml, ListTree, Menu, Moon, Plus, Server, Sun, X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Agent365 } from "./agent365";
import { AgentDirectory, useAgentDirectory } from "./catalog";
import { catalog, workflowPattern, type Demo } from "./demo-model";
import { Fleet } from "./fleet-dashboard";
import { RunDemo } from "./run";
import { SourceViewer } from "./source-viewer";
import { themePreferenceKey } from "./theme";
import { DemoIcon } from "./visuals";

const views = [
  { title: "Executar", icon: CirclePlay },
  { title: "Agentes", icon: ListTree },
  { title: "Código", icon: CodeXml },
  { title: "Docs", icon: BookOpen },
] as const;
type Tab = (typeof views)[number]["title"];
const categories = [...new Set(catalog.map((demo) => demo.category))];
const foundryAgentsUrl = process.env.NEXT_PUBLIC_FOUNDRY_AGENTS_URL;
const vendorPlaygroundUrl = process.env.NEXT_PUBLIC_VENDOR_REVIEW_URL;

export default function Page() {
  const [selected, setSelected] = useState(catalog[0]);
  const [tab, setTab] = useState<Tab>("Executar");
  const [version, setVersion] = useState("v1");
  const [thread, setThread] = useState("");
  const [showDirectory, setShowDirectory] = useState(false);
  const [navigationOpen, setNavigationOpen] = useState(false);
  const [initialFile, setInitialFile] = useState<string>();
  const [dark, setDark] = useState(false);
  const directory = useAgentDirectory();
  const agentId = selected.id === "uaml" ? `uaml-${version}` : selected.id;
  const isAgent = !["fleet", "a365"].includes(selected.id);
  const participants = directory.profiles?.filter((profile) => profile.demos.includes(selected.id));
  const pattern = workflowPattern(selected.id);
  const chatWorkspace = !showDirectory && isAgent && tab === "Executar" && !selected.nodes && selected.id !== "voice";
  useEffect(() => {
    setThread(crypto.randomUUID());
    setDark(document.documentElement.classList.contains("dark"));
  }, []);

  function toggleTheme() {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    setDark(next);
    try { localStorage.setItem(themePreferenceKey, next ? "dark" : "light"); }
    catch (error) { console.warn("Dojo theme preference could not be saved", error); }
  }

  function choose(demo: Demo, profile?: string) {
    setNavigationOpen(false);
    if (!showDirectory && selected.id === demo.id) return;
    setShowDirectory(false);
    setSelected(demo);
    setTab("Executar");
    setInitialFile(undefined);
    if (profile === "uaml-v1" || profile === "uaml-v2") setVersion(profile.slice(5));
    setThread(crypto.randomUUID());
  }

  const demoContent = tab === "Código" ? <SourceViewer key={`${selected.id}-${initialFile}`} demo={selected} initialFile={initialFile} /> :
    tab === "Agentes" ? <AgentDirectory key={selected.id} {...directory} demo={selected} openDemo={choose}
      openFile={(path) => { setInitialFile(path); setTab("Código"); }} /> :
    tab === "Docs" ? <Docs demo={selected} /> : null;

  return <div className="shell">
    <a className="skip-link" href="#main">Ir para o conteúdo</a>
    <header className="mobile-header">
      <button className="icon-button" type="button" onClick={() => setNavigationOpen((old) => !old)}
        aria-label={navigationOpen ? "Fechar navegação" : "Abrir navegação"} aria-expanded={navigationOpen} aria-controls="demo-navigation">
        {navigationOpen ? <X size={21} /> : <Menu size={21} />}
      </button>
      <span>Zava Agent Dojo</span>
      <span className="local-tag"><i /> Local</span>
      <ThemeToggle dark={dark} onClick={toggleTheme} />
    </header>
    <nav id="demo-navigation" className={`navigation ${navigationOpen ? "is-open" : ""}`} aria-label="Navegação de demonstrações">
      <button className="brand" type="button" onClick={() => choose(catalog[0])}>
        <span className="brand-mark"><Boxes size={22} strokeWidth={1.7} /></span>
        <span><strong>Zava Agent Dojo</strong><small>Microsoft Agent Framework</small></span>
      </button>
      <div className="nav-scroll">
        <button type="button" className={`nav-item nav-directory ${showDirectory ? "selected" : ""}`}
          aria-current={showDirectory ? "page" : undefined} onClick={() => { setShowDirectory(true); setNavigationOpen(false); }}>
          <span className="nav-icon"><ListTree size={17} /></span>
          <span>Catálogo de agentes</span>
          {directory.profiles && <small>{directory.profiles.length}</small>}
        </button>
        {categories.map((category) => <section key={category} className="nav-group">
          <h2>{category}</h2>
          {catalog.filter((item) => item.category === category).map((demo) =>
            <button key={demo.id} type="button" className={`nav-item ${!showDirectory && selected.id === demo.id ? "selected" : ""}`}
              onClick={() => choose(demo)} aria-current={!showDirectory && selected.id === demo.id ? "page" : undefined}>
              <span className="nav-icon"><DemoIcon id={demo.id} /></span><span>{demo.title}</span>
            </button>)}
        </section>)}
      </div>
      <div className="nav-footer">
        <a className="devui-link" href="http://127.0.0.1:8080" target="_blank" rel="noreferrer">
          <Server size={17} /><span>DevUI</span><ArrowUpRight size={14} />
        </a>
        <span className="nav-footer-note"><span className="protocol-dot" /> Ambiente de demonstração</span>
      </div>
    </nav>
    <main id="main" className={chatWorkspace ? "chat-workspace" : undefined}>
      <div className="topline">
        <span>Workspace</span><ChevronRight size={13} aria-hidden="true" />
        <strong>{showDirectory ? "Catálogo" : selected.category}</strong>
        <span className="local-tag"><i /> Ambiente local</span>
        <ThemeToggle dark={dark} onClick={toggleTheme} />
      </div>
      {showDirectory ? <>
        <header className="demo-header">
          <div className="demo-heading"><span className="demo-mark"><ListTree size={23} /></span>
            <div><h1>Catálogo de agentes</h1><p>Conheça os responsáveis por cada caso, suas instruções e como foram construídos.</p></div>
          </div>
        </header>
        <div className="content"><AgentDirectory {...directory} openDemo={choose} /></div>
      </> : <>
        <header className="demo-header">
          <div className="demo-heading">
            <span className="demo-mark"><DemoIcon id={selected.id} size={24} /></span>
            <div><h1>{selected.title}</h1><p>{selected.description}</p></div>
          </div>
          <div className={`badges flow-pattern-${selected.id}`}>
            {pattern && <span className="pattern-label">Padrão: {pattern.name}</span>}
            {selected.tags.filter((tag) => tag !== pattern?.name).map((tag) => <span key={tag}>{tag}</span>)}
          </div>
        </header>
        <div className="tabs" aria-label="Exibição da demonstração">
          {views.filter(({ title }) => title !== "Agentes" || selected.id !== "fleet").map(({ title, icon: Icon }) =>
            <button key={title} type="button" aria-pressed={tab === title} onClick={() => {
              if (title === "Código") setInitialFile(undefined);
              setTab(title);
            }}><Icon size={16} aria-hidden="true" />{title}
              {title === "Agentes" && !!participants?.length && <small>{participants.length}</small>}
            </button>)}
          <div className="view-actions">
            {selected.id === "uaml" && <label>Versão <select value={version} onChange={(event) => {
              setVersion(event.target.value);
              setThread(crypto.randomUUID());
            }}><option>v1</option><option>v2</option></select></label>}
            {selected.id === "hosted" && foundryAgentsUrl && <a className="button foundry-link" href={foundryAgentsUrl} target="_blank" rel="noreferrer"
              aria-label="Abrir projeto no Foundry (nova aba)"><ArrowUpRight size={15} aria-hidden="true" /> <span>Projeto no Foundry</span></a>}
            {selected.id === "concurrent" && vendorPlaygroundUrl && <a className="button foundry-link" href={vendorPlaygroundUrl} target="_blank" rel="noreferrer"
              aria-label="Executar a avaliação de fornecedor no Foundry (nova aba)">
              <ArrowUpRight size={15} aria-hidden="true" /> <span>Executar no Foundry</span>
            </a>}
            {isAgent && <button className="button reset" type="button" title="Nova sessão" aria-label="Nova sessão" onClick={() => setThread(crypto.randomUUID())}><Plus size={16} /> <span>Nova sessão</span></button>}
          </div>
        </div>
        {isAgent && !thread && <p className="content" role="status">Preparando sessão…</p>}
        {isAgent && !!thread && <CopilotKit key={`${agentId}-${thread}`} runtimeUrl="/api/copilotkit" useSingleEndpoint={false} enableInspector={false}>
          <RunDemo demo={selected} agentId={agentId} threadId={thread} show={tab === "Executar"}>{demoContent}</RunDemo>
        </CopilotKit>}
        {!isAgent && <div className="content">
          {demoContent ?? (selected.id === "a365" ? <Agent365 demo={selected} /> : <Fleet foundryUrl={foundryAgentsUrl} />)}
        </div>}
      </>}
    </main>
  </div>;
}

function ThemeToggle({ dark, onClick }: { dark: boolean; onClick: () => void }) {
  const Icon = dark ? Sun : Moon;
  return <button type="button" className="icon-button theme-toggle" aria-pressed={dark}
    aria-label="Tema escuro" title={dark ? "Usar tema claro" : "Usar tema escuro"} onClick={onClick}>
    <Icon size={17} aria-hidden="true" />
  </button>;
}

function Docs({ demo }: { demo: Demo }) {
  return <article className="docs">
    <h2>O que esta demo mostra</h2><p>{demo.description}</p>
    {demo.prompt && <><h2>Como testar</h2><blockquote>{demo.prompt}</blockquote></>}
    {demo.id === "sequential" && <p>Aprove e rejeite em sessões diferentes. O rascunho não é enviado para ninguém.</p>}
    {demo.id === "concurrent" && <p>O mapa interativo acompanha a execução local. O Hosted Agent opcional{" "}
      <code>zava-vendor-review</code> pode executar o mesmo workflow Concurrent e retornar três pareceres pela API Responses.
      Para exibir o atalho <strong>Executar no Foundry</strong>, configure <code>NEXT_PUBLIC_VENDOR_REVIEW_URL</code>.</p>}
    {demo.id === "voice" && <p>Abra o Dojo em <code>http://127.0.0.1:3000</code>, permita o microfone e fale após “Pronto para ouvir”.
      A configuração do agente compartilhado com a demo hospedada está em <strong>Código</strong>, no arquivo <code>docs/cloud.md</code>.</p>}
    <p><a href={demo.docs} target="_blank" rel="noreferrer">Documentação oficial <ArrowUpRight size={13} /></a></p>
  </article>;
}
