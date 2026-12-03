from types import SimpleNamespace

import pytest

pytest.importorskip("microsoft_agents.hosting.aiohttp")

from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer

from backend.m365.channel import create_app


class FixtureModel:
    async def run(self, text: str, *, stream: bool):
        assert stream
        yield SimpleNamespace(text=f"Foi recebido: {text}")


async def test_playground_activity_uses_the_m365_sdk_and_streaming():
    replies = []
    connector = web.Application()

    async def reply(request):
        replies.append(await request.json())
        return web.json_response({"id": "reply"})

    connector.router.add_post("/{path:.*}", reply)
    async with TestServer(connector) as server:
        async with TestClient(TestServer(create_app(agent_factory=FixtureModel, playground_port=server.port))) as client:
            activity = {
                "id": "q", "type": "message", "text": "Olá", "channelId": "emulator",
                "from": {"id": "user"}, "recipient": {"id": "agent"}, "conversation": {"id": "demo"},
                "serviceUrl": str(server.make_url("/")),
            }
            assert (await client.post("/api/messages", json=activity)).status == 202
            assert any(row.get("text") == "Foi recebido: Olá" for row in replies)
            activity["serviceUrl"] = "https://example.com/"
            assert (await client.post("/api/messages", json=activity)).status == 401
