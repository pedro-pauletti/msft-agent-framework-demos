import asyncio
from contextlib import asynccontextmanager
from types import SimpleNamespace

from ag_ui.core import RunAgentInput
from fastapi import WebSocketDisconnect

from backend import voice


def voice_run():
    return RunAgentInput(thread_id="thread", run_id="run", state={}, messages=[], tools=[], context=[], forwarded_props={})


def configure(monkeypatch, endpoint="https://demo.services.ai.azure.com"):
    monkeypatch.setenv("FOUNDRY_PROJECT_ENDPOINT", "https://demo.services.ai.azure.com/api/projects/main")
    monkeypatch.setenv("VOICE_LIVE_ENDPOINT", endpoint)
    monkeypatch.setenv("HOSTED_AGENT_NAME", "zava-support")
    monkeypatch.setenv("HOSTED_AGENT_VERSION", "1")


async def test_voice_does_not_open_media_for_a_different_account(monkeypatch):
    configure(monkeypatch, endpoint="https://other.services.ai.azure.com")
    events = [event async for event in voice.voice_events(voice_run())]
    assert [event.type.value for event in events] == ["RUN_STARTED", "RUN_ERROR"]
    assert events[-1].code == "VOICE_ENDPOINT_INVALID"
    assert not voice.sessions


async def test_voice_streams_both_transcripts_and_binary_audio_until_client_closes(monkeypatch):
    configure(monkeypatch)
    close = asyncio.Event()
    media_packets = []
    media_controls = []
    events = asyncio.Queue()
    played = b"\x01\x00\x02\x00"
    pcm = b"\x03\x00\x04\x00"
    state = SimpleNamespace(done=asyncio.Event())

    class Socket:
        def __init__(self):
            self.state = state
            self.sent = False

        async def receive_bytes(self):
            if not self.sent:
                self.sent = True
                return pcm
            await close.wait()
            raise WebSocketDisconnect()

        async def send_bytes(self, data):
            media_packets.append(data)

        async def send_text(self, data):
            media_controls.append(data)

    async def cloud():
        while True:
            yield await events.get()

    async def append(*, audio):
        assert audio == "AwAEAA=="
        events.put_nowait(SimpleNamespace(type="input_audio_buffer.speech_started", item_id="user-id"))
        events.put_nowait(SimpleNamespace(type="input_audio_buffer.speech_stopped"))
        events.put_nowait(SimpleNamespace(type="conversation.item.input_audio_transcription.completed",
                                          item_id="user-id", content_index=0, transcript="Pedido ZV-1001"))

    async def create_response():
        response = SimpleNamespace(id="reply-id", status="completed", usage=SimpleNamespace(input_tokens=12, output_tokens=8))
        events.put_nowait(SimpleNamespace(type="response.created", response=response))
        events.put_nowait(SimpleNamespace(type="response.audio_transcript.delta", response_id=response.id,
                                          item_id="reply-item", content_index=0, delta="Em "))
        events.put_nowait(SimpleNamespace(type="response.audio.delta", response_id=response.id, delta=played))
        events.put_nowait(SimpleNamespace(type="response.audio_transcript.done", response_id=response.id,
                                          item_id="reply-item", content_index=0, transcript="Em trânsito."))
        events.put_nowait(SimpleNamespace(type="response.done", response=response))

    class Connection:
        def __init__(self):
            self.session = SimpleNamespace(update=self.update)
            self.input_audio_buffer = SimpleNamespace(append=append)
            self.response = SimpleNamespace(create=create_response)

        async def update(self, *, session):
            assert session.input_audio_transcription.language == "pt-BR"
            assert session.turn_detection.create_response is False
            assert session.turn_detection.interrupt_response is False
            events.put_nowait(SimpleNamespace(type="session.updated", session=Session()))

        def __aiter__(self):
            return cloud()

    class Session(dict):
        id = "voice-session"

        def __init__(self):
            super().__init__(agent={"name": "zava-support"})

    @asynccontextmanager
    async def connect(**kwargs):
        assert (kwargs["agent_name"], kwargs["agent_version"], kwargs["project_name"]) == ("zava-support", "1", "main")
        yield Connection()

    monkeypatch.setattr(voice, "connect", connect)
    monkeypatch.setattr(voice, "credential", lambda: None)
    received = []
    async with asyncio.timeout(5):
        async for event in voice.voice_events(voice_run()):
            received.append(event)
            value = getattr(event, "value", None) or {}
            if value.get("kind") == "media":
                voice.sessions[value["key"]].set_result(Socket())
            elif value.get("kind") == "summary":
                close.set()
    turn_events = [event.value for event in received if getattr(event, "value", {}).get("kind") == "transcript"]
    assert [(item["speaker"], item["stage"], item["text"]) for item in turn_events] == [
        ("user", "start", ""), ("user", "done", "Pedido ZV-1001"),
        ("assistant", "delta", "Em "), ("assistant", "done", "Em trânsito."),
    ]
    assert turn_events[0]["turnId"] == turn_events[1]["turnId"]
    assert turn_events[2]["turnId"] == turn_events[3]["turnId"]
    assert media_packets == [played]
    assert media_controls == ["clear"]
    assert received[-2].value["usage"] == {"input_tokens": 12, "output_tokens": 8}
    assert received[-1].type.value == "RUN_FINISHED"
    assert state.done.is_set() and not voice.sessions
