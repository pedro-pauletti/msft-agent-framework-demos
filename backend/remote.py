import json
import logging
import os
import time
from collections.abc import AsyncIterator
from uuid import uuid4

import httpx
from ag_ui.core import (
    RunAgentInput, RunErrorEvent, RunFinishedEvent, RunStartedEvent,
    TextMessageContentEvent, TextMessageEndEvent, TextMessageStartEvent,
)
from ag_ui.encoder import EventEncoder
from azure.core.exceptions import AzureError
from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from .settings import credential
from .telemetry import observe, telemetry

remote_router = APIRouter()
logger = logging.getLogger(__name__)


async def hosted_events(run: RunAgentInput) -> AsyncIterator:
    yield RunStartedEvent(thread_id=run.thread_id, run_id=run.run_id)
    endpoint = os.getenv("HOSTED_AGENT_RESPONSES_URL")
    if not endpoint:
        yield RunErrorEvent(message="Configure HOSTED_AGENT_RESPONSES_URL após implantar o agente.", code="HOSTED_NOT_CONFIGURED")
        return
    url = httpx.URL(endpoint)
    if url.scheme != "https" or not url.host or not url.host.endswith(".services.ai.azure.com") or url.userinfo:
        yield RunErrorEvent(message="Endpoint inválido: use a URL HTTPS oficial do agente Foundry.", code="HOSTED_ENDPOINT_INVALID")
        return
    started = time.monotonic()
    message = str(uuid4())
    opened = False
    context = [
        {"role": item.role, "content": item.content}
        for item in run.messages
        if item.role in {"user", "assistant"} and isinstance(item.content, str) and item.content
    ]
    try:
        token = await credential().get_token("https://ai.azure.com/.default")
        async with httpx.AsyncClient(timeout=90, follow_redirects=False) as client:
            async with client.stream(
                "POST", url, headers={"Authorization": f"Bearer {token.token}", "Accept": "text/event-stream"},
                json={"input": context, "stream": True, "store": False},
            ) as response:
                response.raise_for_status()
                if "text/event-stream" not in response.headers.get("content-type", ""):
                    raise ValueError("Unexpected content type from hosted endpoint")
                lines = []
                async for line in response.aiter_lines():
                    if line.startswith("data:"):
                        lines.append(line[5:].lstrip(" "))
                    elif not line and lines:
                        event = json.loads("\n".join(lines))
                        lines.clear()
                        event_type = event.get("type")
                        if event_type == "response.output_text.delta" and event.get("delta"):
                            if not opened:
                                opened = True
                                yield TextMessageStartEvent(message_id=message, role="assistant")
                            yield TextMessageContentEvent(message_id=message, delta=event["delta"])
                        elif event_type in {"response.completed", "response.incomplete", "response.failed", "error"}:
                            if opened:
                                yield TextMessageEndEvent(message_id=message)
                            result = event.get("response") or {}
                            usage = result.get("usage") or {}
                            yield telemetry(
                                "summary", ms=round((time.monotonic() - started) * 1000),
                                usage={key: usage[key] for key in ("input_tokens", "output_tokens") if key in usage} or None,
                                model=result.get("model"), providerRunId=result.get("id"), status=event_type,
                            )
                            if event_type == "response.completed":
                                yield RunFinishedEvent(thread_id=run.thread_id, run_id=run.run_id)
                            else:
                                yield RunErrorEvent(message="O agente remoto não concluiu a resposta.", code=event_type)
                            return
        raise ValueError("Hosted stream closed without a terminal event")
    except (httpx.HTTPError, AzureError, ValueError) as exc:
        logger.warning("Hosted invocation failed: %s", type(exc).__name__)
        if opened:
            yield TextMessageEndEvent(message_id=message)
        code = str(exc.response.status_code) if isinstance(exc, httpx.HTTPStatusError) else type(exc).__name__
        yield RunErrorEvent(message=f"Falha ao invocar o agente hospedado ({code}).", code="HOSTED_ERROR")


@remote_router.post("/agui/hosted")
async def hosted(run: RunAgentInput):
    encoder = EventEncoder()
    events = observe(hosted_events(run), "hosted", target="Foundry Hosted", agent=os.getenv("HOSTED_AGENT_NAME"))
    return StreamingResponse(
        (encoder.encode(event) async for event in events), media_type=encoder.get_content_type(),
    )
