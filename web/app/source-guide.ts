type GuideNote = readonly [anchor: string, title: string, explanation: string];

const guides: Record<string, readonly GuideNote[]> = {
  "backend/agents.py": [
    ["def consultar_pedido(", "Ferramenta de rastreio", "O decorador @tool expõe o argumento tipado ao modelo. A consulta lê pedidos fictícios por identificador e não altera nenhum registro."],
    ["def consultar_sala(", "Disponibilidade da sala", "A ferramenta usada no workshop consulta capacidade e pendências simuladas sem fazer reservas."],
    ["def agent(", "Construção compartilhada", "Monta o Agent com cliente de inferência, instrução do caso e extensões opcionais. Os workflows reutilizam a mesma função para construir seus participantes."],
    ["def chat():", "Conversa sem ferramentas", "O assistente de onboarding lembra detalhes do plano. A sessão do AG-UI preserva os turnos sem dar acesso a sistemas externos."],
    ["def tools():", "Chamada de ferramenta", "Conecta a consulta de pedidos ao Agent. A instrução manda verificar o registro antes de afirmar o status."],
    ["def hosted_support():", "Rastreio para conversa falada", "Usa a mesma consulta de pedidos, com respostas curtas e histórico de turnos gerido pelo agente hospedado."],
    ["def rag():", "Resposta com fontes", "Fornece ao modelo a ferramenta de busca por políticas. O agente deve citar somente os arquivos retornados e reconhecer lacunas."],
    ["def hosted_rag():", "Contrato hospedado", "Mantém o manual de pós-venda do exemplo hospedado separado do corpus usado pelas demos locais."],
    ["def skills():", "Procedimentos sob demanda", "O harness recebe o catálogo de skills, permite leituras confiáveis e armazena a memória apenas na sessão, em memória local."],
    ["def declarative(", "Definições UAML", "Seleciona uma das duas versões conhecidas. A factory do MAF constrói o agente a partir do YAML, usando o mesmo cliente de inferência."],
    ["def harness():", "Harness e limites de contexto", "Combina ferramentas, skills e memória de sessão. Os limites de contexto e saída tornam o consumo mais previsível na demo."],
  ],
  "backend/profiles.py": [
    ["BASE = (", "Regras comuns", "Define o idioma e os limites da operação fictícia. Cada papel acrescenta suas próprias instruções a este texto."],
    ["class Profile:", "Modelo de perfil", "Reúne propósito, instrução, arquitetura e demos. A propriedade prompt compõe o texto que será apresentado no catálogo."],
    ["PROFILES = {", "Papéis da operação", "Cada perfil descreve uma responsabilidade concreta. As factories e os participantes dos workflows referenciam estes identificadores."],
    ["def directory()", "Catálogo e versões", "Expõe as instruções dos perfis e lê diretamente os YAMLs do agente declarativo para representar as duas versões sem duplicar o texto."],
  ],
  "backend/workflows.py": [
    ["def participant(", "Participantes reutilizáveis", "Cria cada agente a partir de um perfil. Quando habilitado, o middleware projeta a saída pública da etapa, não o raciocínio interno."],
    ["class DraftApproval:", "Dados para revisão", "O pedido de decisão carrega a pergunta e o rascunho que a pessoa verá antes de responder."],
    ["class HumanReview(", "Pausa humana nativa", "O executor chama request_info e aguarda um booleano. O AG-UI mostra a solicitação na interface sem manter uma chamada ao modelo esperando."],
    ["async def decide(", "Retomada sem nova inferência", "A decisão retoma o mesmo workflow. O resultado distingue aprovação simulada de rejeição; nenhuma mensagem é enviada ao cliente."],
    ["def sequential():", "Pipeline sequencial", "Triagem, redação e revisão recebem a saída anterior em ordem; a etapa humana vem por último."],
    ["def concurrent(", "Análise em paralelo", "Finanças, Conformidade e Operações avaliam o fornecedor em paralelo. O mesmo builder atende ao diagrama local e ao endpoint hospedado."],
    ["def group_chat():", "Conversa compartilhada", "O moderador escolhe entre Comunicação e Operações. Uma condição de término limita a discussão a quatro contribuições."],
    ["def handoff():", "Transferência com contexto", "A triagem inicia a conversa e transfere para a fila adequada. As filas podem devolver o controle à triagem."],
    ["def magentic():", "Delegação com replanejamento", "O gerente pode alternar entre pesquisa e resolução. Limites de rodadas, estagnação e reinicialização controlam a execução."],
  ],
  "backend/knowledge.py": [
    ["def terms(", "Normalização da busca", "Remove acentos, uniformiza maiúsculas e descarta palavras muito frequentes para comparar termos da pergunta e do corpus."],
    ["def index(", "Corpora isolados", "Cada índice usa uma lista explícita de arquivos Markdown. O manual interno não é misturado ao corpus hospedado de pós-venda."],
    ["def retrieve(", "Recuperação citável", "Ordena por termos compartilhados e retorna até dois trechos com seus nomes de arquivo. Sem interseção, não inventa evidência."],
  ],
  "web/app/tool-cards.tsx": [
    ["function decodeResult", "Contrato do resultado", "Valida o JSON recebido no evento TOOL_CALL_RESULT. A interface não precisa interpretar o texto livre do modelo."],
    ["function OrderCard", "Cartão de rastreio", "Exibe os dados da consulta e permite expandir a movimentação ou preparar uma pergunta sobre este pedido."],
    ["function PolicyCard", "Evidências no chat", "Cada arquivo recuperado abre seu próprio trecho. A pergunta sugerida mantém a referência à fonte escolhida."],
    ["export function OrderToolRenderer", "Renderizador de ferramenta CopilotKit", "useRenderTool associa a ferramenta MAF a um componente dentro da conversa. O cartão muda quando o AG-UI entrega o resultado."],
  ],
  "backend/knowledge_base/despesas.md": [
    ["# Despesas e reembolsos", "Prazo e comprovantes", "O agente usa este trecho para mostrar os dados mínimos e distinguir revisão de aprovação."],
  ],
  "backend/knowledge_base/acessos.md": [
    ["# Solicitações de acesso", "Roteiro da fila de TI", "A fonte descreve o perfil mínimo e os aprovadores, sem solicitar credenciais."],
  ],
  "backend/knowledge_base/fornecedores.md": [
    ["# Homologação de fornecedores", "Evidência para conformidade", "Distingue verificações obrigatórias de decisões que exigem revisão humana."],
  ],
  "backend/knowledge_base/indicadores.md": [
    ["# Indicadores de atendimento", "Definição do indicador", "Distingue chamados únicos de linhas de eventos para orientar a investigação da divergência."],
  ],
  "backend/skill_library.py": [
    ["class PreparationWindows(", "Skill reutilizável em classe", "Expõe as janelas fictícias de teste da sala como um recurso consultável."],
    ["def demo_skills():", "Skill definida no código", "Cria uma skill inline com um recurso para acessibilidade em eventos híbridos."],
    ["return SkillsProvider(", "Composição de três fontes", "O provider reúne a skill de arquivo e as skills inline e de classe no mesmo catálogo descoberto pelo agente."],
  ],
  "backend/skills/local-evento/SKILL.md": [
    ["name: local-evento", "Descoberta da skill", "O cabeçalho dá ao agente o nome e a descrição usados para decidir quando carregar este procedimento."],
    ["Carregue a referência", "Leitura antes da resposta", "A instrução encaminha para a referência checklist.md, evitando que os detalhes operacionais precisem estar no prompt base."],
  ],
  "backend/skills/local-evento/references/checklist.md": [
    ["# Checklist do local do evento", "Referência operacional", "O agente lê este conteúdo após escolher a skill de preparação do local."],
  ],
  "backend/uaml/v1.yaml": [
    ["kind: Prompt", "Definição declarativa v1", "Os metadados identificam o tipo e a versão do agente que será criado pela AgentFactory."],
    ["instructions: |", "Triagem em texto livre", "Pede apenas os dados faltantes e orienta de forma segura, sem impor seções à resposta."],
  ],
  "backend/uaml/v2.yaml": [
    ["kind: Prompt", "Definição declarativa v2", "Altera a variante sem trocar o mecanismo de execução, o cliente ou a rota do agente declarativo."],
    ["instructions: |", "Triagem estruturada", "Exige finalidade, escopo, minimização de dados e próximo passo. A distinção entre dados agregados e individuais fica explícita."],
  ],
  "backend/telemetry.py": [
    ["class Run:", "Dados da execução", "Mantém spans, índices de vínculo e contadores no contexto da execução; os offsets são relativos ao início do run."],
    ["class RunSpanProcessor(", "Observação das etapas", "Captura spans em andamento e usa vínculos reais de entrega de mensagens para identificar o caminho percorrido no diagrama."],
    ["def details(", "Atributos para a interface", "Seleciona identificadores, rótulos e horários. O conteúdo de prompts e mensagens não faz parte deste resumo de spans."],
    ["def on_end(", "Término e consumo", "Acrescenta duração e estado. A soma de tokens considera as chamadas de inferência, evitando contagem dupla no nível do agente."],
    ["class PublicStageOutput(", "Saída pública em streaming", "Projeta apenas conteúdos de texto aprovados para a visualização das etapas e limita a quantidade enviada."],
    ["def configure_telemetry()", "Instrumentação OpenTelemetry", "Conecta o processador local ao provider e mantém a captura de dados sensíveis desativada."],
    ["async def observe(", "Projeção no AG-UI", "Mantém o trace ativo durante a execução e intercala eventos sanitizados de telemetria, filtrando raciocínio e detalhes internos do workflow."],
  ],
  "backend/hosted.py": [
    ["async def parse_vendor_review(", "Entrada do workflow hospedado", "Converte a solicitação Responses em mensagens do MAF para o dispatcher do Concurrent."],
    ["def hosted_server(", "Workflow nativo no Foundry", "O ResponsesHostServer recebe uma factory de workflow por solicitação em vez de compartilhar um workflow com estado."],
    ["class HostedDimensions(", "Dimensões da frota", "Marca spans hospedados com projeto, serviço, modelo e, quando informado, versão para separar as séries do painel."],
    ["def main()", "Inicialização e exportação", "Ativa a instrumentação e registra o exportador do Application Insights apenas quando há uma conexão configurada."],
    ["hosted_server(agent_name).run()", "Runtime hospedado", "Serve o agente ou workflow selecionado usando o protocolo Responses."],
  ],
  "backend/remote.py": [
    ["async def hosted_events(", "Chamada ao agente hospedado", "Valida a configuração do endpoint e constrói o histórico a partir das mensagens visíveis. A credencial fica no servidor."],
    ["if event_type == \"response.output_text.delta\"", "Tradução de eventos", "Cada delta Responses vira um evento de texto do AG-UI. O encerramento carrega as métricas que o serviço realmente reportou."],
    ["@remote_router.post(", "Rota SSE", "Codifica os eventos e entrega o stream ao CopilotKit. Se o endpoint falhar, a demo não troca para um agente local."],
  ],
  "Dockerfile": [
    ["FROM python:", "Imagem de execução", "Parte de Python 3.13 e traz o uv para instalar as dependências no ambiente do contêiner."],
    ["COPY pyproject.toml", "Dependências bloqueadas", "Instala a partir do lockfile, sem ferramentas de desenvolvimento, antes de copiar o código do backend."],
    ["EXPOSE 8088", "Entrada do Hosted Agent", "Documenta a porta e inicia o módulo que serve o agente por Responses."],
  ],
  "azure.yaml": [
    ["requiredVersions:", "Extensão do azd", "Declara a extensão Microsoft Foundry para reconhecer a configuração de hospedagem."],
    ["zava-support:", "Agente de rastreio", "Identifica o agente de pedidos e o protocolo Responses. O build remoto instala o requirements.txt e executa main.py."],
    ["zava-policies:", "Agente de políticas", "Reusa o runtime com uma factory distinta, que recupera e cita o corpus fictício local."],
    ["zava-vendor-review:", "Workflow Concurrent", "Publica a mesma avaliação de fornecedor como um Hosted Agent independente, sem alterar os outros serviços."],
    ["infra:", "Provedor de infraestrutura", "Indica ao azd o provedor Microsoft Foundry para este projeto."],
  ],
  "backend/voice.py": [
    ["def voice_target(", "Mesmo projeto", "Antes de conectar, exige o endpoint HTTPS da mesma conta Foundry do projeto."],
    ["@voice_router.websocket(", "Canal local de mídia", "O WebSocket valida a sessão e a origem e mantém em ordem o áudio e o controle de interrupção."],
    ["async def voice_events(", "Sessão observável", "Emite o ciclo de execução AG-UI e associa a sessão de áudio ao agente hospedado configurado."],
    ["await stack.enter_async_context(connect(", "Configuração do Voice Live", "Conecta ao alvo Responses existente por nome e versão; não cria um agente de voz adicional."],
    ["async def read_pcm():", "Áudio de entrada", "Recebe blocos binários do navegador, valida o formato básico e os encaminha ao serviço."],
    ["async def read_cloud():", "Áudio, transcrição e métricas", "Confirma o agente remoto, entrega áudio pelo WebSocket e envia estado, transcrição por turno e uso no AG-UI."],
    ["async def bridge():", "Ponte bidirecional", "Executa captura e retorno juntos e cancela a tarefa restante quando uma delas termina."],
    ["@voice_router.post(", "Rota AG-UI", "Projeta o estado da sessão e os eventos observáveis por SSE."],
  ],
  "web/app/voice.tsx": [
    ["type Capture = {", "Recursos do navegador", "Centraliza stream do microfone, processador, conexão de mídia e fila de áudio de saída."],
    ["const cleanup =", "Limpeza da sessão", "Fecha a conexão, desliga a captura e encerra o contexto de áudio ao sair ou parar a sessão."],
    ["const socket = new WebSocket(", "Transporte de áudio", "Envia PCM recebido do processador e programa a reprodução dos blocos de retorno sem bloquear o fluxo de transcrição."],
    ["async function start()", "Permissão e captura", "Solicita acesso ao microfone e inicializa o AudioWorklet. Uma revisão evita reativar uma sessão já cancelada."],
  ],
  "backend/fleet.py": [
    ["QUERY = \"\"\"", "Agregação de telemetria", "Agrupa consumo por modelo e calcula percentis sobre os spans, sem fazer média de percentis por agente."],
    ["def model_rates()", "Tarifas verificadas", "Lê tarifas por deployment configuradas para a fonte real. Sem tarifa e tokens completos, não há custo de inferência."],
    ["@fleet_router.get(\"/fleet/agents\")", "Inventário do Foundry", "Limita a listagem de agentes hospedados do projeto e devolve nome, versão e estado para o painel."],
    ["@fleet_router.get(\"/fleet\")", "Consulta ao Azure Monitor", "Valida o workspace e a janela de tempo; falhas e respostas parciais não viram métricas fictícias."],
  ],
  "backend/fleet_sample.py": [
    ["RATES =", "Tarifas fictícias", "Os modelos e valores existem apenas na simulação; não são preços do Azure."],
    ["def sample_fleet(", "Carga local", "Gera execuções com ritmos por hora, área e dia da semana. A simulação não usa credenciais nem publica telemetria."],
  ],
  "backend/m365/channel.py": [
    ["class PlaygroundHost(", "Restrição do Playground", "O modo de teste permite somente a combinação local de host e porta prevista para as respostas."],
    ["def create_app(", "Modos de hospedagem", "Configura um canal local de teste ou usa a conexão autenticada do tenant. A escolha de modo não publica o agente."],
    ["async def on_message(", "Activities para o MAF", "Converte a mensagem do canal em uma execução do agente e encaminha os fragmentos pelo mecanismo de resposta do Agents SDK."],
    ["async def receive(", "Entrada de mensagens", "Entrega a atividade recebida ao adaptador do SDK, que cuida do protocolo do canal."],
  ],
  "docs/cloud.md": [
    ["## Hosted Agent", "Hospedagem do agente", "Roteiro de infraestrutura, configuração e implantação. As etapas que escrevem em nuvem exigem aprovação separada."],
    ["## Voice Live", "Teste de voz", "Relaciona os pré-requisitos para ligar o canal de mídia ao mesmo agente hospedado."],
    ["## Frota", "Fonte das métricas", "Explica de onde vêm o inventário e os dados de execução; o painel não substitui registros ausentes por dados sintéticos."],
    ["## Agent 365, duas rotas", "Integração Microsoft 365", "Separa a publicação pelo Foundry da integração pro-code que pode ser exercitada no Playground."],
  ],
};

export function sourceNotes(path: string, lines: string[]) {
  return new Map((guides[path] ?? []).flatMap(([anchor, title, explanation]) => {
    const index = lines.findIndex((line) => line.trimStart().startsWith(anchor));
    if (index === -1) return [];
    let start = index;
    if (path.endsWith(".py") && /^(?:async def|def|class) /.test(anchor)) {
      while (start > 0 && lines[start - 1].trimStart().startsWith("@")) start--;
    }
    return [[start, { title, explanation }] as const];
  }));
}
