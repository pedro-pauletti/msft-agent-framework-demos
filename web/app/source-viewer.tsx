"use client";

import dockerfile from "highlight.js/lib/languages/dockerfile";
import markdown from "highlight.js/lib/languages/markdown";
import python from "highlight.js/lib/languages/python";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";
import { createLowlight } from "lowlight";
import { Braces, Check, ChevronDown, CodeXml, Copy, FileCode2, Files, GitCompare, LockKeyhole, MessageSquareText } from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";
import type { Demo } from "./demo-model";
import { getJson } from "./panels";
import { sourceNotes } from "./source-guide";
import "./source-viewer.css";

const highlighter = createLowlight({ dockerfile, markdown, python, typescript, xml, yaml });
type Language = "dockerfile" | "markdown" | "python" | "typescript" | "yaml";
const languageNames: Record<Language, string> = {
  dockerfile: "Dockerfile", markdown: "Markdown", python: "Python", typescript: "TSX", yaml: "YAML",
};

function languageFor(path: string): Language | undefined {
  if (path === "Dockerfile") return "dockerfile";
  if (path.endsWith(".md")) return "markdown";
  if (path.endsWith(".py")) return "python";
  if (path.endsWith(".tsx")) return "typescript";
  if (/\.ya?ml$/.test(path)) return "yaml";
}

function filename(path: string) {
  return path.slice(path.lastIndexOf("/") + 1);
}

type Token = { text: string; className: string };
type SyntaxNode = ReturnType<typeof highlighter.highlight>["children"][number];

function highlightLines(input: string, language?: Language): Token[][] {
  const lines: Token[][] = [[]];

  function append(value: string, className = "") {
    value.split("\n").forEach((part, index) => {
      if (index > 0) lines.push([]);
      if (part) lines[lines.length - 1].push({ text: part, className });
    });
  }

  function walk(node: SyntaxNode, scopes: string[] = []) {
    if (node.type === "text") append(node.value, scopes.join(" "));
    if (node.type === "element") {
      const classes = node.properties.className;
      const childScopes = Array.isArray(classes) ? [...scopes, ...classes.map(String)] : scopes;
      for (const child of node.children) walk(child, childScopes);
    }
  }

  if (language) {
    for (const node of highlighter.highlight(language, input).children) walk(node);
  } else append(input);
  return lines;
}

export function SourceViewer({ demo, initialFile }: { demo: Demo; initialFile?: string }) {
  const [file, setFile] = useState(initialFile ?? demo.files[0]);
  const [showNotes, setShowNotes] = useState(true);
  const diff = demo.id === "uaml" && file === "diff";
  return <section className="source-ide" aria-label="Editor de código somente leitura">
    <header className="ide-header">
      <div className="ide-title"><CodeXml size={16} aria-hidden="true" /><h2>Código-fonte</h2></div>
      <button type="button" className="ide-notes-toggle" aria-pressed={showNotes} onClick={() => setShowNotes((value) => !value)}>
        <MessageSquareText size={15} aria-hidden="true" /> Notas explicativas
      </button>
    </header>
    <div className="ide-workspace">
      <nav className="ide-explorer" aria-label="Arquivos da demonstração">
        <div className="ide-explorer-title"><Files size={14} aria-hidden="true" /><span>Explorador</span></div>
        {demo.files.map((path) => {
          const language = languageFor(path) ?? "plain";
          return <button key={path} type="button" aria-label={path} title={path} aria-current={file === path ? "true" : undefined}
            className="ide-file" onClick={() => setFile(path)}>
            <FileCode2 size={14} className={`ide-file-${language}`} aria-hidden="true" /><span>{filename(path)}</span>
          </button>;
        })}
        {demo.id === "uaml" && <button className="ide-file" aria-current={diff ? "true" : undefined} type="button" onClick={() => setFile("diff")}>
          <GitCompare size={14} aria-hidden="true" /><span>Comparar v1 e v2</span>
        </button>}
      </nav>
      <div className="ide-selection">
        <label className="ide-file-picker">
          <span>Arquivo</span><select value={file} onChange={(event) => setFile(event.target.value)}>
            {demo.files.map((path) => <option key={path} value={path}>{filename(path)}</option>)}
            {demo.id === "uaml" && <option value="diff">Comparar v1 e v2</option>}
          </select><ChevronDown size={14} aria-hidden="true" />
        </label>
        <SourceDocuments key={`${demo.id}:${file}`} demo={demo} file={file} diff={diff} showNotes={showNotes} />
      </div>
    </div>
  </section>;
}

function SourceDocuments({ demo, file, diff, showNotes }: {
  demo: Demo; file: string; diff: boolean; showNotes: boolean;
}) {
  const [documents, setDocuments] = useState<{ path: string; text: string }[]>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const paths = diff ? demo.files.slice(0, 2) : [file];
    void Promise.all(paths.map(async (path) => {
      const result = await getJson<{text: string}>(
        `/demo-api/source/${demo.id}?file=${encodeURIComponent(path)}`, controller.signal,
      );
      return { path, text: result.text };
    })).then((result) => {
      if (!controller.signal.aborted) setDocuments(result);
    }).catch((failure: Error) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [demo, file, diff, attempt]);

  if (error) return <div className="ide-message" role="alert">
    <p>{error}</p><button className="ide-action" type="button" onClick={() => { setError(""); setAttempt((value) => value + 1); }}>Tentar novamente</button>
  </div>;
  if (!documents) return <p className="ide-message" role="status">Carregando arquivo…</p>;
  return <div className={diff ? "ide-diff" : undefined}>
    {documents.map((document, index) =>
      <CodeDocument key={document.path} {...document} showNotes={showNotes} compare={documents[1 - index]?.text} />)}
  </div>;
}

function CodeDocument({ path, text, showNotes, compare }: {
  path: string; text: string; showNotes: boolean; compare?: string;
}) {
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const language = languageFor(path);
  const source = text.replace(/\r\n/g, "\n");
  const rows = useMemo(() => highlightLines(source, language), [source, language]);
  const plainLines = useMemo(() => source.split("\n"), [source]);
  const notes = useMemo(() => sourceNotes(path, plainLines), [path, plainLines]);
  const comparison = useMemo(() => compare === undefined ? undefined : new Set(compare.replace(/\r\n/g, "\n").split("\n")), [compare]);

  async function copyFile() {
    try { await navigator.clipboard.writeText(text); setCopy("copied"); }
    catch { setCopy("failed"); }
  }

  return <figure className="ide-document">
    <figcaption className="ide-tabbar">
      <span className="ide-tab" title={path}><Braces size={15} aria-hidden="true" /> <span>{filename(path)}</span></span>
      <button className="ide-action" type="button" onClick={() => void copyFile()} aria-label={`Copiar código de ${filename(path)}`}>
        {copy === "copied" ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
        <span>{copy === "copied" ? "Copiado" : "Copiar"}</span>
      </button>
    </figcaption>
    <div className="ide-breadcrumb" title={path}>{path.split("/").join("  ›  ")}</div>
    <div className="ide-scroll" tabIndex={0} role="region" aria-label={`Código de ${filename(path)}`}>
      <ol className="ide-lines" aria-label="Linhas do arquivo">
        {rows.map((tokens, index) => {
          const note = showNotes ? notes.get(index) : undefined;
          const changed = comparison?.has(plainLines[index]) === false;
          return <li key={index} className="ide-line">
            {note && <aside className="ide-note" aria-label={`Nota explicativa · linha ${index + 1}`}>
              <MessageSquareText size={14} aria-hidden="true" />
              <div><strong>{note.title}</strong><p>{note.explanation}</p></div>
            </aside>}
            <div className={`ide-code-row${changed ? " is-changed" : ""}`}>
              <span className="ide-line-number" aria-hidden="true">{index + 1}</span>
              <code>{tokens.length ? tokens.map((token, part) => token.className
                ? <span className={token.className} key={part}>{token.text}</span>
                : <Fragment key={part}>{token.text}</Fragment>) : "\u00a0"}</code>
            </div>
          </li>;
        })}
      </ol>
    </div>
    <footer className="ide-status">
      <span><LockKeyhole size={12} aria-hidden="true" /> Somente leitura</span>
      <span>{language ? languageNames[language] : "Texto"}<i aria-hidden="true" />UTF-8</span>
    </footer>
    {copy === "failed" && <p className="ide-message" role="alert">Não foi possível acessar a área de transferência.</p>}
    {copy === "copied" && <span className="sr-only" role="status">Código original copiado.</span>}
  </figure>;
}
