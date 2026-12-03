import asyncio
import json
from functools import partial
from uuid import uuid4

import httpx
import pytest
from ag_ui.core import RunFinishedEvent, RunStartedEvent, TextMessageContentEvent
from agent_framework import Agent, BaseChatClient, ChatResponseUpdate, Content, ResponseStream
from opentelemetry.trace import Link
from opentelemetry.sdk.trace import TracerProvider

from backend.app import AGENTS, SOURCE_FILES, WORKFLOWS, build_app, create_app
from backend import agents, hosted, workflows
from backend.knowledge import consultar_politica, consultar_politica_pos_venda
from backend.profiles import PROFILES
from backend.telemetry import RunSpanProcessor, observe


class FixtureClient(BaseChatClient):
    """Local model fixture; real AG-UI and MAF execution are not mocked."""

    def _inner_get_response(self, *, messages, stream, options, **kwargs):
        async def chunks():
            yield ChatResponseUpdate(contents=[Content.from_text("Zava ")], role="assistant", response_id="answer")
            await asyncio.sleep(0)
            yield ChatResponseUpdate(contents=[Content.from_text("online.")], role="assistant", response_id="answer")

        assert stream
        return ResponseStream(chunks())


def input_for(text):
    return {
        "threadId": uuid4().hex,
        "runId": uuid4().hex,
        "state": {},
        "messages": [{"id": "q", "role": "user", "content": text}],
        "tools": [],
        "context": [],
        "forwardedProps": {},
    }


def event_data(response):
    return [json.loads(line[6:]) for line in response.text.splitlines() if line.startswith("data: ")]


@pytest.fixture
def client(monkeypatch):
    monkeypatch.delenv("HOSTED_AGENT_RESPONSES_URL", raising=False)
    monkeypatch.delenv("VOICE_LIVE_ENDPOINT", raising=False)
    monkeypatch.delenv("AZURE_MONITOR_WORKSPACE_ID", raising=False)
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=build_app({"chat": lambda: Agent(client=FixtureClient(), name="fixture")}, {})),
        base_url="http://127.0.0.1",
    )


async def test_agui_stream_has_text_deltas_and_no_invented_usage(client):
    async with client:
        response = await client.post("/agui/chat", json=input_for("ping"))
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    events = event_data(response)
    assert events[0]["type"] == "RUN_STARTED"
    assert [event["delta"] for event in events if event["type"] == "TEXT_MESSAGE_CONTENT"] == ["Zava ", "online."]
    assert events[-1]["type"] == "RUN_FINISHED"
    assert events[-2]["value"]["usage"] is None


async def test_unavailable_cloud_demos_fail_explicitly(client):
    async with client:
        for route, code in (("hosted", "HOSTED_NOT_CONFIGURED"), ("voice", "VOICE_NOT_CONFIGURED")):
            response = await client.post(f"/agui/{route}", json=input_for("ping"))
            events = event_data(response)
            assert events[0]["type"] == "RUN_STARTED"
            assert events[-1]["type"] == "RUN_ERROR"
            assert events[-1]["code"] == code
        assert (await client.get("/fleet", params={"hours": 24})).status_code == 503


async def test_study_mode_can_browse_without_azure_configuration(monkeypatch):
    monkeypatch.delenv("FOUNDRY_PROJECT_ENDPOINT", raising=False)
    monkeypatch.delenv("FOUNDRY_MODEL", raising=False)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=create_app()), base_url="http://127.0.0.1",
    ) as client:
        assert (await client.get("/catalog/agents")).json()["agents"]
        simulation = await client.get("/fleet", params={"source": "synthetic"})
        assert simulation.json()["rows"]
        response = await client.post("/agui/chat", json=input_for("Olá"))
        assert [event["type"] for event in event_data(response)] == ["RUN_STARTED", "RUN_ERROR"]
        assert event_data(response)[-1]["code"] == "INFERENCE_NOT_CONFIGURED"


async def test_only_demo_source_is_served(client):
    async with client:
        for demo, files in SOURCE_FILES.items():
            for file in files:
                response = await client.get(f"/source/{demo}", params={"file": file})
                assert response.status_code == 200, file
                assert response.json()["text"]
        for file in (".env", "../backend/agents.py", "backend/workflows.py"):
            assert (await client.get("/source/chat", params={"file": file})).status_code == 404


async def test_catalog_lists_the_configured_agent_instructions(client):
    async with client:
        response = await client.get("/catalog/agents")
    assert response.status_code == 200
    records = {record["id"]: record for record in response.json()["agents"]}
    assert records["orders"]["instructions"] == PROFILES["orders"].prompt
    assert set(records["orders"]["demos"]) == {"tools", "hosted", "voice", "a365"}
    assert records["uaml-v1"]["instructions"] != records["uaml-v2"]["instructions"]
    assert all(record["architecture"] for record in records.values())


@pytest.mark.parametrize(("decision", "expected"), [(True, "aprovado"), (False, "rejeitado")])
async def test_native_sequential_pauses_and_resumes_once(monkeypatch, decision, expected):
    monkeypatch.setattr(workflows, "agent", lambda *args, **kwargs: agents.agent(*args, client=FixtureClient(), **kwargs))
    app = build_app({}, {"sequential": workflows.sequential})
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://127.0.0.1") as client:
        start = input_for("Avalie um atendimento fictício.")
        initial = event_data(await client.post("/agui/sequential", json=start))
        assert [event["stepName"] for event in initial if event["type"] == "STEP_STARTED"][-1] == "aprovacao"
        assert any(event.get("value", {}).get("kind") == "stageText"
                   for event in initial if event.get("name") == "zava.telemetry.v1")
        interrupt = initial[-1]["outcome"]["interrupts"][0]
        assert interrupt["metadata"]["agent_framework"]["data"]["draft"] == "Zava online."
        resume = {
            **input_for("unused"), "threadId": start["threadId"], "messages": [],
            "resume": [{"interruptId": interrupt["id"], "status": "resolved", "payload": decision}],
        }
        unrelated = event_data(await client.post("/agui/sequential", json={**resume, "threadId": uuid4().hex}))
        assert unrelated[-1]["type"] == "RUN_ERROR"
        resumed = event_data(await client.post("/agui/sequential", json={**resume, "runId": uuid4().hex}))
        assert resumed[-1]["type"] == "RUN_FINISHED"
        assert expected in "".join(event["delta"] for event in resumed if event["type"] == "TEXT_MESSAGE_CONTENT")
        replay = event_data(await client.post("/agui/sequential", json={**resume, "runId": uuid4().hex}))
        assert replay[-1]["type"] == "RUN_ERROR"


def test_catalogue_instantiates_the_real_maf_factories(monkeypatch):
    monkeypatch.setenv("FOUNDRY_PROJECT_ENDPOINT", "https://example.services.ai.azure.com/api/projects/test")
    monkeypatch.setenv("FOUNDRY_MODEL", "test-deployment")
    assert AGENTS["uaml-v1"]().name != AGENTS["uaml-v2"]().name
    for factory in AGENTS.values():
        assert callable(factory().run)
    assert set(WORKFLOWS["handoff"]().executors) == {"triagem", "acessos", "despesas"}
    for factory in WORKFLOWS.values():
        assert len(factory().executors) >= 3


async def test_hosted_responses_streams_all_three_concurrent_outputs(monkeypatch):
    seen = []

    def fixture_agent(name, *args, **kwargs):
        seen.append((name, kwargs["client"]))
        return agents.agent(name, *args, **kwargs)

    monkeypatch.setattr(workflows, "agent", fixture_agent)
    monkeypatch.setattr(hosted, "new_chat_client", FixtureClient)
    monkeypatch.setattr(hosted, "ResponsesHostServer", partial(hosted.ResponsesHostServer, configure_observability=None))
    server = hosted.hosted_server(hosted.VENDOR_REVIEW)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=server.router), base_url="http://127.0.0.1",
    ) as client:
        for request in ("Avalie a proposta", "Verifique outra proposta"):
            response = await client.post("/responses", json={"input": request, "stream": True, "store": False})
            assert response.status_code == 200
            events = event_data(response)
            assert events[-1]["type"] == "response.completed"
            outputs = {event["output_index"]: event["delta"] for event in events if event["type"] == "response.output_text.delta"}
            assert outputs == {0: "Zava online.", 1: "Zava online.", 2: "Zava online."}
    assert len({id(client) for _, client in seen}) == 6
    assert {name for name, _ in seen} == {"financas", "conformidade", "operacoes"}


async def test_hosted_support_uses_a_fresh_client_for_each_responses_request(monkeypatch):
    class Client(FixtureClient):
        closed = False

        async def close(self):
            self.closed = True

        def _inner_get_response(self, **kwargs):
            assert not self.closed
            return super()._inner_get_response(**kwargs)

    clients = []

    def create_client():
        client = Client()
        clients.append(client)
        return client

    monkeypatch.setattr(agents, "new_chat_client", create_client)
    monkeypatch.setattr(agents, "chat_client", lambda: clients[0] if clients else create_client())
    monkeypatch.setattr(hosted, "ResponsesHostServer", partial(hosted.ResponsesHostServer, configure_observability=None))
    server = hosted.hosted_server("zava-support")
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=server.router), base_url="http://127.0.0.1",
    ) as client:
        for prompt in ("Status do ZV-1001", "Última movimentação do ZV-1001"):
            result = await client.post("/responses", json={"input": prompt, "stream": True, "store": False})
            assert result.is_success
            assert event_data(result)[-1]["type"] == "response.completed"
    assert len(clients) == 2 and all(client.closed for client in clients)


async def test_observer_yields_a_delta_while_producer_is_still_running():
    release = asyncio.Event()

    async def source():
        yield RunStartedEvent(thread_id="thread", run_id="run")
        yield TextMessageContentEvent(message_id="m", delta="first")
        await release.wait()
        yield RunFinishedEvent(thread_id="thread", run_id="run")

    async with asyncio.timeout(2):
        stream = observe(source(), "chat")
        assert (await anext(stream)).type.value == "RUN_STARTED"
        assert (await anext(stream)).name == "zava.telemetry.v1"
        assert (await anext(stream)).delta == "first"
        release.set()
        assert (await anext(stream)).value["kind"] == "summary"
        assert (await anext(stream)).type.value == "RUN_FINISHED"
        await stream.aclose()


async def test_spans_expose_timing_parentage_and_only_observed_edges():
    provider = TracerProvider(shutdown_on_exit=False)
    provider.add_span_processor(RunSpanProcessor())
    tracer = provider.get_tracer("test")

    async def source():
        yield RunStartedEvent(thread_id="thread", run_id="run")
        with tracer.start_as_current_span("executor.process origin", attributes={"executor.id": "origin"}):
            with tracer.start_as_current_span("message.send") as outgoing:
                context = outgoing.get_span_context()
        with tracer.start_as_current_span("executor.process target", links=[Link(context)],
                                          attributes={"executor.id": "target"}):
            with tracer.start_as_current_span("chat model", attributes={
                "gen_ai.operation.name": "chat", "gen_ai.usage.input_tokens": 9,
                "gen_ai.system.message": "not for the browser",
            }):
                pass
        yield RunFinishedEvent(thread_id="thread", run_id="run")

    try:
        events = [event.value async for event in observe(source(), "sequential") if event.type.value == "CUSTOM"]
    finally:
        provider.shutdown()
    routes = [(event["source"], event["target"]) for event in events if event["kind"] == "edge"]
    assert routes == [("origin", "target")]
    target_start = next(event for event in events if event["kind"] == "span_started" and event["name"] == "executor.process target")
    chat_end = next(event for event in events if event["kind"] == "span" and event["name"] == "chat model")
    assert chat_end["parent"] == target_start["id"]
    assert chat_end["endMs"] >= chat_end["startMs"]
    assert chat_end["usage"] == {"input_tokens": 9}
    assert "not for the browser" not in repr(events)


@pytest.mark.parametrize(("question", "expected"), [
    ("Qual o prazo de reembolso da viagem a trabalho?", "despesas.md"),
    ("Como pedir acesso leitura a um sistema interno?", "acessos.md"),
    ("Precisamos homologar um fornecedor que trata dados de clientes.", "fornecedores.md"),
    ("Como conciliar chamados resolvidos entre o painel e a exportação?", "indicadores.md"),
])
def test_internal_rag_returns_a_citation_for_each_scenario(question, expected):
    assert consultar_politica.func(question)[0]["fonte"] == expected


def test_internal_and_hosted_corpora_stay_separate():
    assert consultar_politica.func("fotossíntese interplanetária") == []
    assert consultar_politica.func("avaria luminária sob medida") == []
    assert consultar_politica_pos_venda.func("Qual o prazo de devolução?")[0]["fonte"] == "devolucoes.md"


async def test_synthetic_fleet_returns_separate_volume_without_azure(client):
    async with client:
        response = await client.get("/fleet", params={"hours": 168, "source": "synthetic"})
    assert response.status_code == 200
    data = response.json()
    assert data["source"] == "synthetic"
    assert {row["agent"] for row in data["rows"]} == {agent["name"] for agent in data["agents"]}
    assert len(data["agents"]) == 6
    assert len({row["period"] for row in data["rows"]}) >= 28
    assert sum(row["runs"] for row in data["rows"]) > 15_000
    assert all(row["successes"] + row["errors"] == row["runs"] for row in data["rows"])
    assert any(row["errors"] for row in data["rows"])
    assert {row["model"] for row in data["rows"]} == data["rates"].keys()
    assert len([item for item in data["latencies"] if "agent" not in item and "period" not in item]) == 1
