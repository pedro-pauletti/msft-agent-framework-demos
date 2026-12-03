# Zava Agent Dojo

Laboratório do **Microsoft Agent Framework em Python**, com React/Next.js, CopilotKit e AG-UI. Estude agentes, ferramentas, RAG, orquestrações e observabilidade com cenários fictícios. A base de conhecimento e os pedidos de exemplo estão neste repositório, sem conexões com sistemas de negócios.

## Rodar localmente

Pré-requisitos: [Python 3.13](https://www.python.org/downloads/), [uv](https://docs.astral.sh/uv/getting-started/installation/), [Node.js 22](https://nodejs.org/) e npm. O exemplo declarativo usa Power Fx via Python.NET; instale o [runtime .NET 10](https://dotnet.microsoft.com/download/dotnet/10.0) para executar todos os agentes.

```text
git clone https://github.com/pedro-pauletti/msft-agent-framework-demos.git
cd msft-agent-framework-demos
uv sync --locked
npm --prefix web ci
```

**Sem Azure:** não crie um `.env`. Você pode explorar o catálogo, o código anotado, os diagramas e o **Monitoramento da frota → Simulação**. O app não simula respostas de modelos.

**Com Azure:** para executar agentes, crie ou reutilize [seu próprio projeto Microsoft Foundry](https://learn.microsoft.com/azure/foundry/tutorials/quickstart-create-foundry-resources) e um deployment de chat que aceite chamada de ferramentas pela API Responses. Instale a [Azure CLI](https://learn.microsoft.com/cli/azure/install-azure-cli), faça `az login` na conta com acesso ao projeto e copie `.env.example` para `.env`. Preencha `FOUNDRY_PROJECT_ENDPOINT` com o endpoint **do projeto** e `FOUNDRY_MODEL` com o **nome do deployment**, não só o nome do modelo. Se usar várias assinaturas, preencha `AZURE_SUBSCRIPTION_ID`. Nenhuma chave é necessária no navegador.

Inicie a API e o frontend em terminais separados, ambos na raiz:

```text
uv run --frozen python -X utf8 -m uvicorn backend.app:create_app --factory --host 127.0.0.1 --port 8000
```

```text
npm --prefix web run dev
```

Abra [http://127.0.0.1:3000](http://127.0.0.1:3000). Com o Foundry configurado, tente **Rastreio de pedidos → Verificar status antes da instalação** para ver um cartão de ferramenta, texto em streaming e traces. Em **Código**, o explorador mostra os arquivos com sintaxe colorida e notas explicativas; **Copiar** copia apenas o arquivo original. Use o botão **Tema escuro** no cabeçalho para alternar a aparência.

**DevUI (opcional):** com o mesmo `.env`, execute em outro terminal:

```text
uv run --frozen python -X utf8 -m backend.devui
```

Abra [http://127.0.0.1:8080](http://127.0.0.1:8080) e use o token local impresso no terminal. Mantenha os serviços em loopback: o Dojo é uma demo de usuário único, não um app pronto para exposição pública. O uso de serviços Azure pode gerar custos.

## Roteiro

| Demo | Observe |
|---|---|
| Chat, Tools e RAG | Planeje o primeiro dia em **Onboarding**. Em **Rastreio de pedidos**, abra a última movimentação. Em **Políticas com evidências**, consulte as regras de reembolso. **Perguntar no chat** prepara uma nova mensagem sem enviá-la. |
| Agent Skills e UAML | Prepare um evento híbrido com skills de arquivo, inline e de classe. No UAML, compare duas triagens do mesmo pedido de dados. |
| Cinco orquestrações | Revise um aviso de TI com aprovação humana, avalie um fornecedor em paralelo, organize um lançamento em grupo, roteie chamados entre TI e Finanças ou investigue uma divergência de indicadores. A avaliação de fornecedor também pode ser hospedada no Foundry. |
| Harness | Planeje um workshop, consulte a capacidade e o teste da sala S-204. Observe apenas os componentes e spans efetivamente utilizados. |
| Foundry, Voice Live, Frota e Agent 365 | Hospede um agente ou um workflow em seu projeto, conecte o agente de rastreio ao Voice Live e compare **Simulação** com **Azure real**. Consulte o [guia de integrações](docs/cloud.md). |

O `CopilotChatView` renderiza o chat e o CopilotKit roteia cada execução para um `HttpAgent`. O adaptador oficial do MAF implementa a execução local AG-UI; o navegador nunca recebe credenciais do Azure. O inspetor mostra spans sanitizados em árvore, com início e duração, além de eventos e metadados. Clique em um nó para filtrar o inspetor ou em um evento para voltar o mapa àquele momento. Arestas animam apenas quando uma entrega é observada. `—` indica que a origem ainda não reportou o dado.

Nos exemplos de Rastreio e RAG, [`useRenderTool`](https://docs.copilotkit.ai/reference/v2/hooks/useRenderTool) transforma resultados das ferramentas `consultar_pedido` e `consultar_politica` em componentes dentro da conversa. Os cartões usam os resultados recebidos via AG-UI, não o texto gerado pelo modelo. A implementação está na aba **Código**, em `web/app/tool-cards.tsx`.

Workflows pausados e sessões são mantidos em memória no servidor local. Reiniciar o processo encerra esse estado. O canal de teste do Microsoft 365 Agents SDK é opcional e só aceita o callback local do Playground; consulte o runbook antes de configurá-lo.

## Verificar sem serviços de nuvem

```text
uv run --locked --extra m365 pytest -q
npm --prefix web test
npm --prefix web run build
```

O lockfile Python usa o PyPI; o lockfile JavaScript usa o registro público npm. Não versione `.env`, `web/.env.local`, `.azure/`, tokens, traces ou capturas do seu tenant.

Referências: [MAF](https://github.com/microsoft/agent-framework), [MAF Samples](https://github.com/microsoft/Agent-Framework-Samples), [AG-UI e workflows MAF](https://learn.microsoft.com/en-us/agent-framework/integrations/by-component/ui/ag-ui/workflows), [CopilotKit](https://docs.copilotkit.ai/), [protocolo AG-UI](https://docs.ag-ui.com/introduction), [DevUI](https://learn.microsoft.com/en-us/agent-framework/integrations/by-component/ui/devui/).
