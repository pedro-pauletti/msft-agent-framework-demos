import asyncio
import base64
import logging
import os
import time
from collections.abc import AsyncIterator
from contextlib import AsyncExitStack
from urllib.parse import urlsplit
from uuid import uuid4

from ag_ui.core import RunAgentInput, RunErrorEvent, RunFinishedEvent, RunStartedEvent
from ag_ui.encoder import EventEncoder
from azure.ai.voicelive.aio import connect
from azure.ai.voicelive.models import (
    AudioEchoCancellation, AudioInputTranscriptionOptions, AudioNoiseReduction, AzureStandardVoice,
    InputAudioFormat, Modality, OutputAudioFormat, RequestSession, ServerVad, StaticInterimResponseConfig,
)
from azure.core.exceptions import AzureError
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from fastapi.responses import StreamingResponse

from .settings import credential, project_endpoint
from .telemetry import observe, telemetry

voice_router = APIRouter()
logger = logging.getLogger(__name__)
sessions: dict[str, asyncio.Future[WebSocket]] = {}
END = object()
INTERIM_MESSAGES = ["Só um instante, vou conferir."]


class VoiceFailure(RuntimeError):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


def voice_target(endpoint: str) -> str:
    project_url = urlsplit(project_endpoint())
    service_url = urlsplit(endpoint)
    if (
        service_url.scheme != "https" or service_url.netloc != project_url.netloc
        or not service_url.hostname or not service_url.hostname.endswith(".services.ai.azure.com")
        or service_url.username or service_url.password or service_url.port is not None
        or service_url.path not in ("", "/") or service_url.query or service_url.fragment
    ):
        raise VoiceFailure("VOICE_ENDPOINT_INVALID", "Use o endpoint HTTPS da mesma conta Foundry do projeto.")
    parts = project_url.path.strip("/").split("/")
    if len(parts) != 3 or parts[:2] != ["api", "projects"] or not parts[2]:
        raise VoiceFailure("VOICE_ENDPOINT_INVALID", "Use o endpoint Foundry completo do projeto em FOUNDRY_PROJECT_ENDPOINT.")
    return parts[2]


def transcript(item: str, speaker: str, stage: str, *, index: int = 0, text: str = ""):
    return telemetry("transcript", turnId=f"{speaker}:{item}:{index}", speaker=speaker, stage=stage, text=text)


@voice_router.websocket("/voice/media/{key}")
async def media(socket: WebSocket, key: str):
    waiter = sessions.get(key)
    if (
        waiter is None or waiter.done()
        or socket.headers.get("origin") not in {"http://127.0.0.1:3000", "http://localhost:3000"}
    ):
        await socket.close(code=1008)
        return
    sessions.pop(key)
    socket.state.done = asyncio.Event()
    await socket.accept()
    if waiter.done():
        await socket.close(code=1008)
        return
    waiter.set_result(socket)
    await socket.state.done.wait()


async def voice_events(run: RunAgentInput) -> AsyncIterator:
    yield RunStartedEvent(thread_id=run.thread_id, run_id=run.run_id)
    endpoint, agent = os.getenv("VOICE_LIVE_ENDPOINT"), os.getenv("HOSTED_AGENT_NAME")
    if not endpoint or not agent or not os.getenv("FOUNDRY_PROJECT_ENDPOINT"):
        yield RunErrorEvent(message="Configure o projeto, VOICE_LIVE_ENDPOINT e HOSTED_AGENT_NAME no .env.", code="VOICE_NOT_CONFIGURED")
        return

    version = os.getenv("HOSTED_AGENT_VERSION") or None
    key = uuid4().hex
    waiter = asyncio.get_running_loop().create_future()
    sessions[key] = waiter
    socket = None
    tasks: list[asyncio.Task] = []
    events: asyncio.Queue = asyncio.Queue(maxsize=64)
    started = time.monotonic()
    usage_totals: dict[str, int] = {}
    response_id = None

    def summary():
        return telemetry("summary", usage=usage_totals.copy() or None,
                         ms=round((time.monotonic() - started) * 1000), providerRunId=response_id)

    try:
        project = voice_target(endpoint)
        yield telemetry("media", key=key)
        try:
            socket = await asyncio.wait_for(waiter, 15)
        except TimeoutError as exc:
            raise VoiceFailure("VOICE_MEDIA_TIMEOUT", "O navegador não conectou o canal de áudio. Confira a permissão do microfone.") from exc
        async with AsyncExitStack() as stack:
            async with asyncio.timeout(35):
                connection = await stack.enter_async_context(connect(
                    endpoint=endpoint, credential=credential(),
                    agent_name=agent, project_name=project, agent_version=version,
                ))
                await connection.session.update(session=RequestSession(
                    modalities=[Modality.TEXT, Modality.AUDIO],
                    voice=AzureStandardVoice(name="pt-BR-FranciscaNeural"),
                    input_audio_format=InputAudioFormat.PCM16,
                    input_audio_sampling_rate=24000,
                    input_audio_transcription=AudioInputTranscriptionOptions(
                        model="azure-speech", language="pt-BR", phrase_list=["ZV-1001", "ZV-1002"],
                    ),
                    output_audio_format=OutputAudioFormat.PCM16,
                    input_audio_echo_cancellation=AudioEchoCancellation(),
                    input_audio_noise_reduction=AudioNoiseReduction(type="azure_deep_noise_suppression"),
                    turn_detection=ServerVad(
                        prefix_padding_ms=300, silence_duration_ms=600, create_response=False,
                        interrupt_response=False, auto_truncate=False,
                    ),
                    interim_response=StaticInterimResponseConfig(
                        triggers=["latency"], latency_threshold_ms=1100, texts=INTERIM_MESSAGES,
                    ),
                ))
            ready = asyncio.Event()

            async def read_pcm():
                try:
                    await asyncio.wait_for(ready.wait(), 20)
                    while True:
                        packet = await socket.receive_bytes()
                        if 0 < len(packet) <= 8192 and len(packet) % 2 == 0:
                            await connection.input_audio_buffer.append(audio=base64.b64encode(packet).decode("ascii"))
                except WebSocketDisconnect:
                    return

            async def read_cloud():
                nonlocal response_id
                speaking = False
                substantive: set[str] = set()
                interrupted: set[str] = set()
                active_response = False
                current_item: str | None = None
                speaking_user = False
                pending_turn = False

                async def respond_if_ready():
                    nonlocal active_response, pending_turn
                    if pending_turn and not active_response and not speaking_user:
                        pending_turn = False
                        active_response = True
                        await connection.response.create()

                async for event in connection:
                    event_type = getattr(event.type, "value", event.type)
                    if event_type == "session.updated":
                        bound_agent = event.session.get("agent") or {}
                        if bound_agent.get("name") != agent:
                            raise VoiceFailure("VOICE_AGENT_MISMATCH", "O Azure não confirmou o mesmo agente hospedado para voz.")
                        ready.set()
                        await events.put(telemetry("voice", state="Pronto para ouvir", ready=True, agent=agent,
                                                   version=version, sessionId=event.session.id))
                    elif event_type == "input_audio_buffer.speech_started":
                        speaking_user = True
                        pending_turn = False
                        current_item = event.item_id
                        if response_id:
                            interrupted.add(response_id)
                        speaking = False
                        # Stop playback immediately, but let the hosted response finish committing its turn.
                        await socket.send_text("clear")
                        await events.put(telemetry("voice", state="Ouvindo"))
                        await events.put(transcript(event.item_id, "user", "start"))
                    elif event_type == "input_audio_buffer.speech_stopped":
                        speaking_user = False
                        await events.put(telemetry("voice", state="Processando a fala"))
                        await respond_if_ready()
                    elif event_type == "response.created":
                        response_id = event.response.id
                        if speaking_user:
                            interrupted.add(response_id)
                        else:
                            await events.put(telemetry("voice", state="Consultando o agente"))
                    elif event_type == "response.audio.delta":
                        if event.response_id in interrupted:
                            continue
                        if not speaking:
                            speaking = True
                            await events.put(telemetry("voice", state="Respondendo em voz"))
                        await socket.send_bytes(event.delta if isinstance(event.delta, bytes) else base64.b64decode(event.delta))
                    elif event_type in {"conversation.item.input_audio_transcription.delta", "response.audio_transcript.delta"}:
                        if event.delta:
                            speaker = "user" if event_type.startswith("conversation") else "assistant"
                            if speaker == "user" or event.response_id not in interrupted:
                                await events.put(transcript(event.item_id, speaker, "delta", index=event.content_index or 0, text=event.delta))
                    elif event_type in {"conversation.item.input_audio_transcription.completed", "response.audio_transcript.done"}:
                        speaker = "user" if event_type.startswith("conversation") else "assistant"
                        if speaker == "assistant" and event.response_id in interrupted:
                            await events.put(transcript(event.item_id, speaker, "interrupted", index=event.content_index or 0))
                        else:
                            if speaker == "assistant" and event.transcript and event.transcript.strip() not in INTERIM_MESSAGES:
                                substantive.add(event.response_id)
                            await events.put(transcript(event.item_id, speaker, "done", index=event.content_index or 0,
                                                        text=event.transcript or ""))
                        if speaker == "user" and event.item_id == current_item and event.transcript.strip():
                            pending_turn = True
                            await respond_if_ready()
                    elif event_type == "conversation.item.input_audio_transcription.failed":
                        await events.put(transcript(event.item_id, "user", "failed", index=event.content_index or 0))
                    elif event_type == "response.done":
                        usage = getattr(event.response, "usage", None)
                        for name in ("input_tokens", "output_tokens"):
                            if isinstance(count := getattr(usage, name, None), int):
                                usage_totals[name] = usage_totals.get(name, 0) + count
                        await events.put(summary())
                        active_response = False
                        speaking = False
                        if event.response.id not in interrupted:
                            if event.response.status in {"failed", "incomplete"} or (
                                event.response.status == "completed" and event.response.id not in substantive
                            ):
                                await events.put(transcript(event.response.id, "assistant", "empty"))
                            if not pending_turn and not speaking_user:
                                await events.put(telemetry("voice", state="Pronto para ouvir"))
                        substantive.discard(event.response.id)
                        await respond_if_ready()
                    elif event_type == "error":
                        logger.warning("Voice Live provider error (code=%r)", event.error.code)
                        raise VoiceFailure("VOICE_PROVIDER_ERROR", "O serviço Voice Live rejeitou a sessão. Confira o acesso ao projeto e ao agente.")

            async def bridge():
                capture = asyncio.create_task(read_pcm())
                playback = asyncio.create_task(read_cloud())
                try:
                    done, pending = await asyncio.wait({capture, playback}, return_when=asyncio.FIRST_COMPLETED)
                    for task in pending:
                        task.cancel()
                    results = await asyncio.gather(capture, playback, return_exceptions=True)
                    for result in results:
                        if isinstance(result, Exception):
                            raise result
                    if playback in done and capture not in done:
                        raise VoiceFailure("VOICE_DISCONNECTED", "A conexão com o Voice Live foi encerrada pelo serviço.")
                    await events.put(END)
                finally:
                    for task in (capture, playback):
                        if not task.done():
                            task.cancel()
                    await asyncio.gather(capture, playback, return_exceptions=True)

            pump = asyncio.create_task(bridge())
            tasks.append(pump)

            async with asyncio.timeout(300):
                while True:
                    take = asyncio.create_task(events.get())
                    try:
                        done, _ = await asyncio.wait({take, pump}, return_when=asyncio.FIRST_COMPLETED)
                        if pump in done:
                            pump.result()
                        event = await take
                    finally:
                        if not take.done():
                            take.cancel()
                            await asyncio.gather(take, return_exceptions=True)
                    if event is END:
                        break
                    yield event
        yield summary()
        yield RunFinishedEvent(thread_id=run.thread_id, run_id=run.run_id)
    except VoiceFailure as exc:
        logger.warning("Voice Live failed: %s", exc.code)
        yield RunErrorEvent(message=str(exc), code=exc.code)
    except (AzureError, TimeoutError, OSError, ValueError, WebSocketDisconnect) as exc:
        logger.warning("Voice Live failed: %s", type(exc).__name__)
        if isinstance(exc, TimeoutError):
            message = "A sessão expirou ou o serviço não respondeu a tempo. Inicie uma nova sessão de voz."
        elif getattr(exc.__cause__, "status", None) in {401, 403}:
            message = "O Azure negou o acesso ao Voice Live. Verifique a conta da Azure CLI e a função Azure AI User."
        else:
            message = "Não foi possível manter a sessão de voz. Verifique a conexão e o acesso ao agente hospedado."
        yield RunErrorEvent(message=message, code="VOICE_ERROR")
    finally:
        sessions.pop(key, None)
        for task in tasks:
            if not task.done():
                task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        if socket is not None:
            socket.state.done.set()


@voice_router.post("/agui/voice")
async def voice(run: RunAgentInput):
    encoder = EventEncoder()
    events = observe(voice_events(run), "voice", target="Voice Live → Foundry", agent=os.getenv("HOSTED_AGENT_NAME"))
    return StreamingResponse(
        (encoder.encode(event) async for event in events), media_type=encoder.get_content_type(),
    )
