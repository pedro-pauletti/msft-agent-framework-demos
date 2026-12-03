import json
import os
from contextlib import asynccontextmanager
from typing import Final

from ag_ui.core import RunAgentInput, RunErrorEvent, RunStartedEvent
from ag_ui.encoder import EventEncoder
from agent_framework import InMemoryCheckpointStorage
from agent_framework.ag_ui import (
    AgentFrameworkAgent, AgentFrameworkWorkflow, InMemoryAGUIThreadSnapshotStore,
    add_agent_framework_fastapi_endpoint,
)
from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import agents, workflows
from .fleet import fleet_router
from .profiles import directory
from .remote import remote_router
from .settings import ROOT, credential, model_name
from .telemetry import configure_telemetry, observe
from .voice import voice_router

CATALOG: Final = json.loads((ROOT / "web" / "demos.json").read_text(encoding="utf-8"))
SOURCE_FILES = {demo["id"]: frozenset(demo["files"]) for demo in CATALOG}

AGENTS = {
    "chat": agents.chat, "tools": agents.tools, "rag": agents.rag, "skills": agents.skills,
    "harness": agents.harness, "uaml-v1": lambda: agents.declarative("v1"),
    "uaml-v2": lambda: agents.declarative("v2"),
}
WORKFLOWS = {
    "sequential": workflows.sequential, "concurrent": workflows.concurrent,
    "group": workflows.group_chat, "handoff": workflows.handoff, "magentic": workflows.magentic,
}


class ObservedAgent(AgentFrameworkAgent):
    async def run(self, input_data, **kwargs):
        async for event in observe(super().run(input_data, **kwargs), self.name):
            yield event


class ObservedWorkflow(AgentFrameworkWorkflow):
    async def run(self, input_data, **kwargs):
        async for event in observe(super().run(input_data, **kwargs), self.name):
            yield event


@asynccontextmanager
async def lifespan(_: FastAPI):
    configure_telemetry()
    try:
        yield
    finally:
        await credential().close()


def build_app(agent_factories=AGENTS, workflow_factories=WORKFLOWS) -> FastAPI:
    app = FastAPI(title="Zava Agent Dojo", lifespan=lifespan)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])
    for demo_id, factory in agent_factories.items():
        runner = ObservedAgent(factory(), name=demo_id)
        add_agent_framework_fastapi_endpoint(
            app, runner, f"/agui/{demo_id}", single_user=True,
            snapshot_store=InMemoryAGUIThreadSnapshotStore(max_snapshots=48),
        )
    for demo_id, factory in workflow_factories.items():
        def thread_workflow(_thread_id, build=factory):
            return build()

        runner = ObservedWorkflow(
            name=demo_id, workflow_factory=thread_workflow,
            checkpoint_storage=InMemoryCheckpointStorage(),
        )
        add_agent_framework_fastapi_endpoint(app, runner, f"/agui/{demo_id}", single_user=True)

    @app.get("/health")
    def health():
        return {"status": "ready"}

    @app.get("/catalog/agents")
    def catalog():
        return {"agents": directory()}

    @app.get("/source/{demo_id}")
    def source(demo_id: str, file: str):
        if file not in SOURCE_FILES.get(demo_id, ()):
            raise HTTPException(404, "Arquivo não disponível nesta demo.")
        return {"file": file, "text": (ROOT / file).read_text(encoding="utf-8")}

    app.include_router(remote_router)
    app.include_router(voice_router)
    app.include_router(fleet_router)
    return app


def create_app() -> FastAPI:
    if os.getenv("FOUNDRY_PROJECT_ENDPOINT") and model_name():
        return build_app()

    app = build_app({}, {})

    @app.post("/agui/{demo_id}")
    async def cloud_not_configured(demo_id: str, run: RunAgentInput):
        if demo_id not in AGENTS and demo_id not in WORKFLOWS:
            raise HTTPException(404, "Demonstração desconhecida.")
        encoder = EventEncoder()

        async def events():
            yield encoder.encode(RunStartedEvent(thread_id=run.thread_id, run_id=run.run_id))
            yield encoder.encode(RunErrorEvent(
                code="INFERENCE_NOT_CONFIGURED",
                message="Configure FOUNDRY_PROJECT_ENDPOINT e FOUNDRY_MODEL no .env e reinicie a API para executar agentes.",
            ))

        return StreamingResponse(events(), media_type=encoder.get_content_type())

    return app
