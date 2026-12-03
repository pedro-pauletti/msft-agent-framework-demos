from typing import Annotated

from agent_framework import Agent, InMemoryAgentFileStore, InMemoryHistoryProvider, SkillsProvider, create_harness_agent, tool

from .knowledge import consultar_politica, consultar_politica_pos_venda
from .profiles import BASE, PROFILES, UAML
from .settings import chat_client, new_chat_client
from .skill_library import demo_skills

@tool
def consultar_pedido(codigo: Annotated[str, "Identificador ZV-1001 ou ZV-1002"]) -> dict[str, str]:
    """Lê o status de um pedido fictício. Não altera nenhum pedido real."""
    pedidos = {
        "ZV-1001": {"item": "Pendente Aurora sob medida", "status": "Em trânsito",
                    "previsao": "próximo dia útil", "ultimo_evento": "Transferência para a unidade de distribuição"},
        "ZV-1002": {"item": "Arandela Lume com difusor de vidro", "status": "Entregue",
                    "previsao": "entrega registrada", "ultimo_evento": "Baixa de entrega na portaria às 16h20"},
    }
    return pedidos.get(codigo.strip().upper(), {"status": "Pedido fictício não encontrado"})


@tool
def consultar_sala(codigo: Annotated[str, "Identificador da sala, por exemplo S-204"]) -> dict[str, str]:
    """Lê a preparação de uma sala fictícia; não agenda nem reserva."""
    if codigo.strip().upper() != "S-204":
        return {"status": "Sala fictícia não encontrada"}
    return {"status": "Pré-reserva em revisão", "capacidade": "24 pessoas", "pendencia": "Teste de áudio remoto"}


def agent(name: str, instructions: str, *, tools=None, description=None, history=False, client=None, middleware=None):
    return Agent(
        client=client if client is not None else chat_client(),
        name=name,
        description=description,
        instructions=f"{BASE}\n{instructions}",
        tools=tools,
        middleware=middleware,
        require_per_service_call_history_persistence=history,
    )


def chat():
    profile = PROFILES["concierge"]
    return agent("Assistente", profile.instructions, description=profile.description)


def tools():
    profile = PROFILES["orders"]
    return agent("Pedidos", profile.instructions, description=profile.description, tools=[consultar_pedido])


def hosted_support():
    profile = PROFILES["orders"]
    return Agent(
        client=new_chat_client(), name="Pedidos", description=profile.description,
        instructions=(
            "Você atende pedidos de uma empresa fictícia. Responda em português do Brasil. "
            f"{profile.instructions}\n"
            "Fale como numa conversa: responda primeiro à pergunta, em uma ou duas frases curtas. "
            "Use texto corrido, sem Markdown, listas, títulos ou rótulos como Fatos, Hipóteses e Próximo passo. "
            "Se precisar distinguir uma previsão de uma certeza, explique com palavras do dia a dia. "
            "Em uma pergunta de continuação, use o pedido já citado na conversa; não peça o código de novo. "
            "Não solicite pagamento ou dados pessoais."
        ),
        tools=[consultar_pedido],
        context_providers=[InMemoryHistoryProvider(source_id="zava-hosted-support-history")],
        default_options={"store": False},
    )


def rag():
    profile = PROFILES["policies"]
    return agent("Politicas", profile.instructions, description=profile.description, tools=[consultar_politica])


def hosted_rag():
    profile = PROFILES["hosted-policies"]
    return agent("Politicas", profile.instructions, description=profile.description,
                 tools=[consultar_politica_pos_venda], client=new_chat_client())


def skills():
    return create_harness_agent(
        client=chat_client(), name="EspecialistaSkills", skills_provider=demo_skills(),
        agent_instructions=PROFILES["skills"].prompt,
        auto_approval_rules=[SkillsProvider.read_only_tools_auto_approval_rule],
        file_memory_store=InMemoryAgentFileStore(),
        disable_web_search=True,
    )


def declarative(version: str):
    from agent_framework.declarative import AgentFactory

    if version not in {"v1", "v2"}:
        raise ValueError(f"Unknown declarative version: {version}")
    return AgentFactory(client=chat_client()).create_agent_from_yaml_path(UAML / f"{version}.yaml")


def harness():
    return create_harness_agent(
        client=chat_client(), name="HarnessZava",
        agent_instructions=PROFILES["harness"].prompt,
        tools=[consultar_sala],
        skills_provider=demo_skills(),
        auto_approval_rules=[SkillsProvider.read_only_tools_auto_approval_rule],
        file_memory_store=InMemoryAgentFileStore(),
        disable_web_search=True,
        max_context_window_tokens=4096,
        max_output_tokens=1024,
    )
