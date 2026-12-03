from collections.abc import Callable
from dataclasses import dataclass
from typing import Never

from agent_framework import AgentExecutorResponse, AgentResponse, BaseChatClient, Executor, Message, WorkflowContext, handler, response_handler
from agent_framework.orchestrations import (
    ConcurrentBuilder, GroupChatBuilder, HandoffBuilder, MagenticBuilder, SequentialBuilder,
)

from .agents import agent
from .knowledge import consultar_politica, new_policy_tool
from .profiles import PROFILES


def participant(name, profile_id, *, publish_output=True, **kwargs):
    profile = PROFILES[profile_id]
    if publish_output:
        from .telemetry import PublicStageOutput

        kwargs["middleware"] = [PublicStageOutput()]
    return agent(name, profile.instructions, description=profile.description, **kwargs)


@dataclass
class DraftApproval:
    prompt: str
    draft: str


class HumanReview(Executor):
    @handler
    async def review(self, result: AgentExecutorResponse, ctx: WorkflowContext) -> None:
        await ctx.request_info(
            DraftApproval(prompt="Aprovar o registro fictício deste rascunho?", draft=result.agent_response.text),
            response_type=bool,
        )

    @response_handler
    async def decide(self, request: DraftApproval, approved: bool, ctx: WorkflowContext[Never, AgentResponse]) -> None:
        if approved:
            text = f"Simulação: rascunho aprovado e registrado.\n\n{request.draft}"
        else:
            text = "Rascunho rejeitado. Nenhuma mensagem foi enviada ou registrada."
        await ctx.yield_output(AgentResponse(messages=[Message("assistant", contents=[text])]))


def sequential():
    triagem = participant("triagem", "triage")
    redacao = participant("redacao", "draft")
    revisao = participant("revisao", "review")
    return SequentialBuilder(
        participants=[triagem, redacao, revisao, HumanReview(id="aprovacao")],
        intermediate_output_from=[triagem, redacao, revisao],
    ).build()


def concurrent(*, publish_output: bool = True, client_factory: Callable[[], BaseChatClient] | None = None):
    def branch(name, profile, **kwargs):
        if client_factory is not None:
            kwargs["client"] = client_factory()
        return participant(name, profile, publish_output=publish_output, **kwargs)

    financas = branch("financas", "product")
    conformidade = branch("conformidade", "eligibility",
                          tools=[new_policy_tool() if client_factory is not None else consultar_politica])
    operacoes = branch("operacoes", "logistics")
    return ConcurrentBuilder(
        name="vendor-review",
        participants=[financas, conformidade, operacoes],
        intermediate_output_from=[financas, conformidade, operacoes] if publish_output else None,
    ).build()


def group_chat():
    comunicacao = participant("comunicacao", "care")
    operacoes = participant("operacoes", "operations")
    manager = participant("moderador", "moderator", publish_output=False)
    return GroupChatBuilder(
        participants=[comunicacao, operacoes],
        orchestrator_agent=manager,
        intermediate_output_from=[comunicacao, operacoes],
        termination_condition=lambda messages: sum(msg.role == "assistant" for msg in messages) >= 4,
    ).build()


def handoff():
    triagem = participant("triagem", "router", publish_output=False, history=True)
    acessos = participant("acessos", "delivery", publish_output=False, tools=[consultar_politica], history=True)
    despesas = participant("despesas", "returns", publish_output=False, tools=[consultar_politica], history=True)
    return (
        HandoffBuilder(participants=[triagem, acessos, despesas])
        .with_start_agent(triagem)
        .add_handoff(triagem, [acessos, despesas])
        .add_handoff(acessos, [triagem])
        .add_handoff(despesas, [triagem])
        .build()
    )


def magentic():
    pesquisa = participant("pesquisa", "evidence", tools=[consultar_politica])
    redacao = participant("redacao", "resolution")
    gerente = participant("gerente", "manager", publish_output=False)
    return MagenticBuilder(
        participants=[pesquisa, redacao], manager_agent=gerente,
        intermediate_output_from=[pesquisa, redacao],
        max_round_count=6, max_stall_count=2, max_reset_count=1,
    ).build()
