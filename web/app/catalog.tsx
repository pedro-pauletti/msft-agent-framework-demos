"use client";

import { ArrowRight, BookOpen, Bot, FileCode2, Search, Workflow } from "lucide-react";
import { useEffect, useState } from "react";
import { catalog, type AgentProfile, type Demo } from "./demo-model";
import { getJson } from "./panels";
import { DemoIcon } from "./visuals";

export function useAgentDirectory() {
  const [profiles, setProfiles] = useState<AgentProfile[]>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void getJson<{ agents: AgentProfile[] }>("/demo-api/catalog/agents", controller.signal)
      .then(({ agents }) => { setProfiles(agents); setError(""); })
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [retry]);
  return { profiles, error, reload: () => { setError(""); setRetry((revision) => revision + 1); } };
}

export function AgentDirectory({ profiles, error, reload, openDemo, openFile, demo }: ReturnType<typeof useAgentDirectory> & {
  demo?: Demo;
  openDemo: (demo: Demo, profileId: string) => void;
  openFile?: (path: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const agents = (profiles ?? []).filter((profile) => !demo || profile.demos.includes(demo.id));
  const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const normalized = normalize(query.trim());
  const filtered = agents.filter((profile) =>
    normalize([profile.title, profile.description, ...profile.architecture].join(" ")).includes(normalized),
  );
  const selected = filtered.find(({ id }) => id === selectedId) ?? filtered[0];
  if (error) return <div className="notice" role="alert">
    <BookOpen size={18} /><div><strong>Não foi possível carregar os perfis</strong><p>{error}</p></div>
    <button className="button" onClick={reload}>Tentar novamente</button>
  </div>;
  if (!profiles) return <div className="directory-skeleton" role="status">Carregando perfis…</div>;
  return <div className="directory">
    <section className="directory-list" aria-label="Lista de agentes">
      {!demo && <label className="directory-search">
        <Search size={16} aria-hidden="true" />
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por agente ou recurso" aria-label="Buscar agentes" />
      </label>}
      <div className="directory-count">{filtered.length} {filtered.length === 1 ? "agente" : "agentes"}</div>
      {filtered.map((profile) => <button key={profile.id} type="button" className="directory-item"
        aria-pressed={selected?.id === profile.id} onClick={() => setSelectedId(profile.id)}>
        <span className="item-mark"><Bot size={16} aria-hidden="true" /></span>
        <span><strong>{profile.title}</strong><small>{profile.architecture[0]}</small></span>
      </button>)}
      {!filtered.length && <p className="muted">{demo ? "Esta demo não executa um agente." : "Nenhum agente corresponde à busca."}</p>}
    </section>
    {selected && <article className="profile" aria-labelledby="profile-title">
      <header className="profile-header">
        <div className="profile-mark"><Bot size={25} aria-hidden="true" /></div>
        <div><h2 id="profile-title">{selected.title}</h2><p>{selected.description}</p></div>
      </header>
      <section>
        <h3><Workflow size={16} /> Arquitetura</h3>
        <ol className="profile-architecture">
          {selected.architecture.map((part) => <li key={part}>{part}</li>)}
        </ol>
      </section>
      <section>
        <div className="profile-label"><h3><FileCode2 size={16} /> Instrução do agente</h3>
          {openFile && (demo?.files.includes(selected.file) || demo?.files.includes("backend/profiles.py")) &&
            <button type="button" className="text-button" onClick={() =>
              openFile(selected.id.startsWith("uaml-") ? selected.file : demo.files.includes("backend/profiles.py") ? "backend/profiles.py" : selected.file)
            }>Ver definição <ArrowRight size={14} /></button>}
        </div>
        <pre className="profile-prompt">{selected.instructions}</pre>
      </section>
      {selected.example && <section><h3><BookOpen size={16} /> Exemplo de atendimento</h3><p className="profile-example">{selected.example}</p></section>}
      {!demo && <section className="profile-demos">
        <h3>Onde executar</h3>
        {selected.demos.flatMap((id) => catalog.filter((item) => item.id === id)).map((item) =>
          <button key={item.id} type="button" className="button" onClick={() => openDemo(item, selected.id)}>
            <DemoIcon id={item.id} /> {item.title} <ArrowRight size={14} />
          </button>)}
      </section>}
    </article>}
  </div>;
}
