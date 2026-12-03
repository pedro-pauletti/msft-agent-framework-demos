"use client";

import {
  ArrowDownRight, ArrowUpRight, Bot, Cloud, CodeXml, Fingerprint, FolderGit2, MonitorCog, ShieldCheck,
  SquareTerminal, Workflow, type LucideIcon,
} from "lucide-react";
import type { Demo } from "./demo-model";
import { SourceViewer } from "./source-viewer";

const links = {
  registry: "https://learn.microsoft.com/en-us/azure/foundry/agents/concepts/agent-365-integration",
  publish: "https://learn.microsoft.com/en-us/azure/foundry/agents/how-to/publish-copilot",
  source: "https://learn.microsoft.com/en-us/azure/foundry/agents/how-to/deploy-hosted-agent-code",
  toolkit: "https://learn.microsoft.com/en-us/azure/foundry/how-to/develop/vs-code-agents-workflow-pro-code",
  canvas: "https://learn.microsoft.com/en-us/azure/foundry/agents/concepts/foundry-canvas",
  permissions: "https://learn.microsoft.com/en-us/azure/foundry/agents/how-to/grant-agent-365-permissions",
  sdk: "https://learn.microsoft.com/en-us/microsoft-agent-365/developer/quickstart-python-agent-framework",
  blueprint: "https://learn.microsoft.com/en-us/microsoft-agent-365/developer/registration",
  telemetry: "https://learn.microsoft.com/en-us/microsoft-agent-365/developer/microsoft-opentelemetry",
};

type Step = { title: string; detail: string; icon: LucideIcon };
const hostedSteps: Step[] = [
  { title: "Código MAF", detail: "Agente Python servido por ResponsesHostServer.", icon: Bot },
  { title: "Foundry Hosted Agent", detail: "Deploy gera uma versão e uma identidade Entra.", icon: Cloud },
  { title: "Publicação no tenant", detail: "Publique para Copilot ou Teams e obtenha aprovação do administrador.", icon: Fingerprint },
  { title: "Registro do Agent 365", detail: "Confirme a sincronização e aplique políticas à identidade.", icon: ShieldCheck },
];
const sdkSteps: Step[] = [
  { title: "Código MAF", detail: "Reutilize o agente de rastreio e suas ferramentas.", icon: Bot },
  { title: "Microsoft 365 Agents SDK", detail: "Activities entram no endpoint /api/messages.", icon: CodeXml },
  { title: "Blueprint e publicação", detail: "Registre a identidade, configure consentimento e publique o manifesto.", icon: Fingerprint },
  { title: "Registro do Agent 365", detail: "Valide a instância e governe seu acesso no centro de administração.", icon: ShieldCheck },
];

const cli = `# Na raiz do Dojo, com o projeto existente selecionado
azd extension install microsoft.foundry --version '>=1.0.0-beta.2'
az login --tenant $tenantId
azd auth login --tenant-id $tenantId
azd env new dojo-hosted --subscription $subscriptionId --location $location
azd env set AZURE_RESOURCE_GROUP $resourceGroup
azd env set AZURE_AI_PROJECT_ID $projectId
azd env set AZURE_AI_PROJECT_ENDPOINT $projectEndpoint
azd env set FOUNDRY_PROJECT_ENDPOINT $projectEndpoint
azd env set AZURE_TENANT_ID $tenantId
azd env set AZURE_AI_MODEL_DEPLOYMENT_NAME $modelDeployment

# Implanta uma versão hospedada sem publicar no tenant
azd deploy zava-support --no-prompt
azd ai agent show zava-support --output json
azd ai agent invoke zava-support "Qual o status do pedido fictício ZV-1001?" --new-session`;

function Reference({ href, children }: { href: string; children: string }) {
  return <a className="integration-link" href={href} target="_blank" rel="noreferrer">{children}<ArrowUpRight size={13} aria-hidden="true" /></a>;
}

function Steps({ steps, label }: { steps: Step[]; label: string }) {
  return <ol className="integration-steps" role="list" aria-label={label}>
    {steps.map(({ title, detail, icon: Icon }) => <li key={title}>
      <Icon aria-hidden="true" size={18} />
      <div><strong>{title}</strong><p>{detail}</p></div>
    </li>)}
  </ol>;
}

export function Agent365({ demo }: { demo: Demo }) {
  return <article className="integration">
    <header className="integration-intro">
      <h2><Workflow size={19} aria-hidden="true" /> Do agente MAF à governança</h2>
      <p>As duas rotas chegam ao registro do Agent 365. A primeira usa a publicação do Foundry; a segunda dá ao seu app o controle do canal de mensagens.</p>
      <nav aria-label="Rotas de integração">
        <a href="#via-foundry">Via Foundry Hosted Agent <ArrowDownRight size={14} aria-hidden="true" /></a>
        <a href="#via-sdk">Via Microsoft 365 Agents SDK <ArrowDownRight size={14} aria-hidden="true" /></a>
      </nav>
    </header>

    <section className="integration-route" id="via-foundry" aria-labelledby="via-foundry-title">
      <h2 id="via-foundry-title"><Cloud size={19} aria-hidden="true" /> Via Foundry Hosted Agent</h2>
      <Steps steps={hostedSteps} label="Fluxo via Foundry Hosted Agent" />
      <p><strong>Deploy não é publicação.</strong> Depois de testar a versão ativa, use <strong>Publish → Teams and Microsoft Copilot</strong> no portal Foundry. Para disponibilizar à organização, selecione <em>People in your organization</em> e peça a aprovação no centro de administração do Microsoft 365. Em um tenant com Agent 365 habilitado, confira o registro e as políticas aplicáveis à identidade.</p>
      <div className="integration-methods">
        <details open>
          <summary><SquareTerminal size={17} aria-hidden="true" /> Azure Developer CLI</summary>
          <p>Instale o Azure CLI (<code>az</code>) e o Azure Developer CLI (<code>azd</code>).
            Preencha as variáveis do exemplo com os valores do seu projeto, região e deployment conforme o guia em <code>docs/cloud.md</code>.
            Se o ambiente já existir, selecione-o com <code>azd env select dojo-hosted</code>.</p>
          <pre className="integration-command" tabIndex={0}><code>{cli}</code></pre>
          <Reference href={links.source}>Referência: deploy a partir do código-fonte</Reference>
        </details>
        <details>
          <summary><MonitorCog size={17} aria-hidden="true" /> Microsoft Foundry Toolkit no VS Code</summary>
          <p>Abra a pasta com <code>azure.yaml</code> e, na paleta, execute <strong>Foundry Toolkit: Deploy Hosted Agent</strong>. Escolha o projeto existente, o agente e <strong>Code</strong> com modo <strong>Remote</strong>. Revise e implante. Depois, use o <strong>Hosted Agent Playground</strong> para testar a versão.</p>
          <Reference href={links.toolkit}>Guia do Toolkit</Reference>
        </details>
        <details>
          <summary><FolderGit2 size={17} aria-hidden="true" /> GitHub Copilot App</summary>
          <p>Instale o plugin <code>microsoft-foundry</code>, abra a pasta do Dojo e selecione o projeto no <strong>Foundry Canvas</strong>. Em <strong>Deploy &amp; test</strong>, use <strong>Inspect Locally</strong> para conferir a execução e <strong>Deploy to Foundry</strong> para implantar após revisar o destino. Use <strong>Test in Foundry Portal</strong> para verificar a versão publicada no Foundry.</p>
          <Reference href={links.canvas}>Guia do Foundry Canvas</Reference>
        </details>
      </div>
      <div className="integration-references">
        <Reference href={links.publish}>Publicação no Copilot e Teams</Reference>
        <Reference href={links.registry}>Sincronização com o registro</Reference>
        <Reference href={links.permissions}>Permissões para telemetria do Agent 365</Reference>
      </div>
    </section>

    <section className="integration-route" id="via-sdk" aria-labelledby="via-sdk-title">
      <h2 id="via-sdk-title"><CodeXml size={19} aria-hidden="true" /> Via Microsoft 365 Agents SDK</h2>
      <Steps steps={sdkSteps} label="Fluxo via Microsoft 365 Agents SDK" />
      <p>O exemplo abaixo é o adaptador real desta demo. <code>CloudAdapter</code> recebe Activities; o handler de <code>message</code> executa o agente MAF com <code>stream=True</code> e transmite os fragmentos pelo SDK.</p>
      <SourceViewer demo={{ ...demo, files: ["backend/m365/channel.py"] }} />
      <details className="integration-methods">
        <summary>Executar no Agents Playground</summary>
        <pre className="integration-command" tabIndex={0}><code>{"uv sync --frozen --extra m365\nuv run --frozen --extra m365 python -X utf8 -m backend.m365.channel"}</code></pre>
        <p>Aponte o Playground para <code>http://127.0.0.1:3978/api/messages</code> e envie uma pergunta sobre <code>ZV-1001</code>. Esse modo não registra nada no tenant.</p>
      </details>
      <p>Para a rota governada, configure o <code>SERVICE_CONNECTION</code> autenticado, registre o blueprint e a identidade no Entra, obtenha os consentimentos e publique o manifesto. O SDK de mensagens não exporta telemetria por si só: para isso, configure separadamente a Microsoft OpenTelemetry Distro para o Agent 365.</p>
      <div className="integration-references">
        <Reference href={links.sdk}>Quickstart Python</Reference>
        <Reference href={links.blueprint}>Configurar o blueprint</Reference>
        <Reference href={links.telemetry}>Configurar telemetria</Reference>
      </div>
    </section>
  </article>;
}
