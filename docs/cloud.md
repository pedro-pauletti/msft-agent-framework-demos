# Foundry, Voice Live, Azure Monitor e Agent 365

Use **seu próprio projeto** e credenciais. A demo local não requer hospedagem no Azure; as etapas abaixo são opcionais, podem gerar cobrança e não publicam nada no tenant por padrão.

## Hosted Agent

O `azure.yaml` declara `zava-support` (rastreio), `zava-policies` (RAG de pós-venda) e `zava-vendor-review` (workflow Concurrent), em Python 3.13 com build remoto. O `.agentignore` limita o pacote ao código de execução, dependências e corpus fictício. O deploy a partir do código-fonte não usa ACR nem Docker. Consulte [Hosted Agents do MAF](https://learn.microsoft.com/en-us/agent-framework/hosting/foundry-hosted-agent?pivots=programming-language-python), [deploy a partir do código-fonte](https://learn.microsoft.com/en-us/azure/foundry/agents/how-to/deploy-hosted-agent-code) e [permissões](https://learn.microsoft.com/en-us/azure/foundry/agents/concepts/hosted-agent-permissions).

1. Use um projeto Foundry existente em região compatível e um deployment de modelo de chat. Instale o [Azure Developer CLI](https://learn.microsoft.com/en-us/azure/developer/azure-developer-cli/install-azd) e a extensão `microsoft.foundry`.
2. Na raiz, configure um ambiente azd apontando para o projeto. Exemplo PowerShell (substitua os placeholders):

   ```powershell
   $tenantId = 'YOUR-TENANT-ID'
   $subscriptionId = 'YOUR-SUBSCRIPTION-ID'
   $resourceGroup = 'YOUR-RESOURCE-GROUP'
   $location = 'YOUR-AZURE-REGION'
   $accountName = 'YOUR-FOUNDRY-ACCOUNT'
   $projectName = 'YOUR-FOUNDRY-PROJECT'
   $projectEndpoint = "https://$accountName.services.ai.azure.com/api/projects/$projectName"
   $modelDeployment = 'YOUR-MODEL-DEPLOYMENT'

   az login --tenant $tenantId
   azd auth login --tenant-id $tenantId
   azd extension install microsoft.foundry --version '>=1.0.0-beta.2'
   $projectId = az cognitiveservices account project show --subscription $subscriptionId `
     --name $accountName --resource-group $resourceGroup --project-name $projectName --query id -o tsv

   azd env new dojo-hosted --subscription $subscriptionId --location $location
   azd env set AZURE_RESOURCE_GROUP $resourceGroup
   azd env set AZURE_TENANT_ID $tenantId
   azd env set AZURE_AI_PROJECT_ID $projectId
   azd env set AZURE_AI_PROJECT_ENDPOINT $projectEndpoint
   azd env set FOUNDRY_PROJECT_ENDPOINT $projectEndpoint
   azd env set AZURE_AI_MODEL_DEPLOYMENT_NAME $modelDeployment
   ```

3. Implante `azd deploy zava-support` e, opcionalmente, `azd deploy zava-policies` ou `azd deploy zava-vendor-review`. Se reutilizar o ambiente, `azd env select dojo-hosted` substitui `azd env new`. A identidade do agente precisa ter acesso ao deployment; siga as permissões da documentação em vez de usar chaves.
4. Em `azd ai agent show zava-support --output json`, confira a versão `active` e copie a URL **Responses** em `agent_endpoints.responses` para `HOSTED_AGENT_RESPONSES_URL` no `.env`. Use a URL completa, incluindo o parâmetro de versão da API, não o endpoint genérico do projeto. Teste com `azd ai agent invoke zava-support "Qual o status do pedido fictício ZV-1001?" --new-session` ou pela demo **Foundry Hosted Agent**, que não faz fallback local. O [endpoint estável](https://learn.microsoft.com/en-us/azure/foundry/agents/how-to/configure-agent) permite selecionar outra versão ativa.

Para habilitar os atalhos no Dojo, crie `web/.env.local` com `NEXT_PUBLIC_FOUNDRY_AGENTS_URL` (URL da lista de agentes do seu projeto no portal) e, se aplicável, `NEXT_PUBLIC_VENDOR_REVIEW_URL` (valor de `playground_url` de `azd ai agent show zava-vendor-review --output json`). Reinicie o frontend. Esses valores são visíveis no navegador: não inclua tokens nem credenciais.

### Avaliação de fornecedor como Hosted Agent

Execute `azd deploy zava-vendor-review`, copie o Playground do seu agente e abra pelo atalho **Avaliação de fornecedor → Executar no Foundry**, se configurado. O runtime cria o `ConcurrentBuilder` por requisição usando [`ResponsesHostServer(workflow=…, parse_response=…)`](https://learn.microsoft.com/en-us/agent-framework/hosting/foundry-hosted-agent?pivots=programming-language-python). Finanças, Conformidade e Operações recebem a proposta em paralelo; Conformidade consulta o manual fictício. A API Responses entrega os pareceres sem executar uma contratação. Use a demo local para acompanhar o mapa e os eventos AG-UI de cada etapa.

## Voice Live

No `.env`, use `HOSTED_AGENT_NAME=zava-support`, preencha `HOSTED_AGENT_VERSION` com a versão ativa e configure `HOSTED_AGENT_RESPONSES_URL` com o endpoint Responses do mesmo agente. `VOICE_LIVE_ENDPOINT` é o endpoint **base da sua conta** (`https://YOUR-ACCOUNT.services.ai.azure.com`), sem o caminho do projeto. O backend usa a Azure CLI, não uma chave no navegador. Verifique a disponibilidade do Voice Live na sua região e a função **Azure AI User**.

1. Abra `http://127.0.0.1:3000`, escolha **Voice Live**, clique em **Ativar microfone** e permita o acesso no navegador.
2. Espere **Pronto para ouvir**. Diga “Qual é o status do pedido de código Z V, mil e um?” e faça uma pausa. Para um segundo turno, diga “Qual foi a última movimentação desse pedido?”.
3. Confira **Transcrição ao vivo**: o Azure Speech apresenta sua fala ao final de cada trecho; a resposta aparece formatada à medida que chega. A voz neural `pt-BR-FranciscaNeural` lê a resposta; se a consulta demorar, o Voice Live pode dizer “Só um instante, vou conferir”. Ao detectar que você voltou a falar, o Dojo corta o áudio anterior e já escuta a nova pergunta. O backend deixa o turno interrompido concluir o histórico antes de solicitar a próxima resposta. Clique em **Encerrar voz** para liberar o microfone.

O [Voice Live conecta diretamente ao Hosted Agent Responses](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/how-to-voice-live-hosted-agent-integration). O estilo falado é instruído no Hosted Agent porque o modo agente do Voice Live não aceita trocar `instructions` na sessão. Não há agente de voz adicional. O WebSocket local leva PCM e o sinal de descarte da fila de áudio em ordem; estado, transcrição e consumo seguem pelo AG-UI. O Dojo envia o áudio ao Azure para processamento, mas não grava o áudio nem salva a transcrição em arquivo.

## Frota

- **Simulação:** seis agentes fictícios e até sete dias de carga local, com horários de pico e variação de falhas. Não invoca modelos, grava traces no Azure nem usa preços reais.
- **Azure real:** vincule o seu Application Insights ao Foundry e configure `AZURE_MONITOR_WORKSPACE_ID` com o **Workspace ID** do Log Analytics correspondente, não com o ID ARM. A conta da Azure CLI precisa conseguir ler os logs. Para métricas reais, habilite a exportação do Hosted Agent para esse Application Insights conforme a [documentação de tracing](https://learn.microsoft.com/azure/foundry/observability/how-to/trace-agent-setup). Depois execute os agentes para gerar dados. O painel agrega spans MAF marcados para o projeto e calcula p95 sobre as execuções da seleção; a ingestão pode levar alguns minutos.
- **FinOps:** `FLEET_TOKEN_RATES_JSON` aceita uma tabela opcional por nome exato de deployment, com `input`, `output` em USD por milhão de tokens e `source` para a referência da tarifa. Use valores confirmados para o deployment e sua modalidade. Chamadas sem ambos os contadores ou sem tarifa não entram no custo; a cobertura indicada mostra a parcela disponível. O custo é estimado e não é uma fatura: não inclui cache diferenciado, hospedagem, ferramentas ou descontos. Veja o [Foundry Control Plane](https://learn.microsoft.com/en-us/azure/foundry/control-plane/overview).

## Agent 365, duas rotas

- **Foundry Hosted Agent:** após autorização do tenant, use [publicação de agentes para Copilot e Teams](https://learn.microsoft.com/en-us/azure/foundry/agents/how-to/publish-copilot). Aguarde a aprovação para o escopo organizacional e confira o registro no centro de administração. Veja [Agent 365 no Foundry](https://learn.microsoft.com/en-us/azure/foundry/agents/concepts/agent-365-integration) para licença, termos, telemetria e permissões. Blueprint/autopilot é uma opção distinta que exige elegibilidade e aprovação administrativa. O deploy pelo CLI, [Toolkit do VS Code](https://learn.microsoft.com/en-us/azure/foundry/how-to/develop/vs-code-agents-workflow-pro-code) ou [Foundry Canvas](https://learn.microsoft.com/en-us/azure/foundry/agents/concepts/foundry-canvas) não substitui a publicação no tenant.
- **Pro-code:** instale `uv sync --frozen --extra m365`; inicie `uv run --frozen --extra m365 python -X utf8 -m backend.m365.channel`. Use o [Microsoft 365 Agents Playground](https://learn.microsoft.com/en-us/microsoft-365/agents-sdk/quickstart) com `http://127.0.0.1:3978/api/messages` e pergunte por ZV-1001. Esse canal usa Activities (fora do app web AG-UI). Antes de publicar no Teams, use o [quickstart Agent 365 Python](https://learn.microsoft.com/en-us/microsoft-agent-365/developer/quickstart-python-agent-framework) para configurar a identidade, canal, manifesto, blueprint e registro no tenant de teste. Use `M365_MODE=authenticated` com a configuração SDK correspondente e só então habilite o endpoint autenticado. Não publique o modo local anônimo nem use um túnel público com ele. Se autorizado, configure a [Microsoft OpenTelemetry Distro](https://learn.microsoft.com/en-us/microsoft-agent-365/developer/microsoft-opentelemetry) para o destino Agent 365, não o SDK de observabilidade descontinuado.
