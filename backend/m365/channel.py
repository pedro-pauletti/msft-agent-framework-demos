import os

from aiohttp import web
from microsoft_agents.activity import load_configuration_from_env
from microsoft_agents.authentication.msal import MsalConnectionManager
from microsoft_agents.hosting.aiohttp import CloudAdapter, jwt_authorization_middleware, start_agent_process
from microsoft_agents.hosting.core import (
    AgentApplication, AgentAuthConfiguration, AnonymousTokenProvider, ConnectionManager, MemoryStorage,
    OutboundHostValidator, TurnContext, TurnState,
)
from yarl import URL

from ..agents import tools
from ..settings import credential


class PlaygroundHost(OutboundHostValidator):
    def __init__(self, port: int) -> None:
        super().__init__(enabled=True, include_default_microsoft_hosts=False)
        self.port = port

    def is_allowed(self, url: str | URL) -> bool:
        try:
            target = URL(url)
            return (
                target.scheme == "http" and target.host in {"localhost", "127.0.0.1"}
                and target.port == self.port and target.user is None and target.password is None
            )
        except ValueError:
            return False


def create_app(*, playground: bool = True, agent_factory=tools, playground_port: int = 56150) -> web.Application:
    config = {} if playground else load_configuration_from_env(os.environ)
    if playground:
        auth = AgentAuthConfiguration(anonymous_allowed=True)
        connections = ConnectionManager(lambda _: AnonymousTokenProvider(), {"SERVICE_CONNECTION": auth})
        validator = PlaygroundHost(playground_port)
    else:
        settings = config.get("CONNECTIONS", {}).get("SERVICE_CONNECTION", {}).get("SETTINGS", {})
        auth = AgentAuthConfiguration(**settings, anonymous_allowed=False, validate_issuer=True)
        if not auth.client_id or not auth.TENANT_ID:
            raise RuntimeError("Configure CLIENTID e TENANTID no SERVICE_CONNECTION antes de ativar o canal autenticado.")
        connections = MsalConnectionManager(**config)
        validator = OutboundHostValidator(enabled=True)
    adapter = CloudAdapter(connection_manager=connections, host_validator=validator)
    channel = AgentApplication[TurnState](
        storage=MemoryStorage(), adapter=adapter, connection_manager=connections, **config,
    )
    agent = agent_factory()

    @channel.activity("message")
    async def on_message(context: TurnContext, _: TurnState):
        text = (context.activity.text or "").strip()
        if not text:
            return
        stream = context.streaming_response
        async for part in agent.run(text, stream=True):
            if part.text:
                stream.queue_text_chunk(part.text)
        await stream.end_stream()

    app = web.Application(middlewares=[jwt_authorization_middleware], client_max_size=128 * 1024)
    app["agent_configuration"] = auth

    async def receive(request: web.Request) -> web.Response:
        return await start_agent_process(request, channel, adapter)

    async def health(_: web.Request) -> web.Response:
        return web.json_response({"status": "ready", "surface": "Playground" if playground else "Microsoft 365"})

    async def close(_: web.Application) -> None:
        await credential().close()

    app.router.add_get("/api/messages", health)
    app.router.add_post("/api/messages", receive)
    app.on_cleanup.append(close)
    return app


def main() -> None:
    playground = os.getenv("M365_MODE", "playground") == "playground"
    host = "127.0.0.1" if playground else os.getenv("M365_BIND_HOST", "127.0.0.1")
    web.run_app(create_app(playground=playground), host=host, port=3978)


if __name__ == "__main__":
    main()
