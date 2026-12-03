import os

from agent_framework import Message
from agent_framework_foundry_hosting import HostedResponseRequest, ResponsesHostServer, WorkflowTurn, response_input_messages
from agent_framework.observability import enable_instrumentation
from opentelemetry import trace
from opentelemetry.sdk.trace import Span, SpanProcessor
from opentelemetry.sdk.trace.export import BatchSpanProcessor

from .agents import hosted_rag, hosted_support
from .settings import model_name, new_chat_client, project_endpoint
from .workflows import concurrent

HOSTED_AGENTS = {"zava-support": hosted_support, "zava-policies": hosted_rag}
VENDOR_REVIEW = "zava-vendor-review"


async def parse_vendor_review(request: HostedResponseRequest) -> WorkflowTurn[list[Message]]:
    return WorkflowTurn(input=await response_input_messages(request))


def hosted_server(agent_name: str) -> ResponsesHostServer:
    if agent_name == VENDOR_REVIEW:
        return ResponsesHostServer(
            workflow=lambda _request: concurrent(publish_output=False, client_factory=new_chat_client),
            parse_response=parse_vendor_review,
        )
    if agent_name not in HOSTED_AGENTS:
        raise ValueError(f"Unknown hosted demo: {agent_name}")
    return ResponsesHostServer(HOSTED_AGENTS[agent_name], history_source="agent" if agent_name == "zava-support" else "agent_server")


class HostedDimensions(SpanProcessor):
    def on_start(self, span: Span, parent_context=None) -> None:
        span.set_attribute("zava.foundry.project", project_endpoint().rsplit("/", 1)[-1])
        span.set_attribute("zava.run.destination", "hosted")
        span.set_attribute("zava.hosted.name", os.getenv("ZAVA_HOSTED_SERVICE_NAME", "zava-support"))
        if model := model_name():
            span.set_attribute("zava.hosted.model", model)
        if version := os.getenv("ZAVA_HOSTED_SERVICE_VERSION"):
            span.set_attribute("zava.hosted.version", version)


def main() -> None:
    agent_name = os.getenv("ZAVA_HOSTED_SERVICE_NAME", "zava-support")
    enable_instrumentation(enable_sensitive_data=False, enable_message_events=False)
    if connection := os.getenv("APPLICATIONINSIGHTS_CONNECTION_STRING"):
        from azure.monitor.opentelemetry.exporter import AzureMonitorTraceExporter
        from opentelemetry.sdk.resources import Resource
        from opentelemetry.sdk.trace import TracerProvider

        provider = TracerProvider(resource=Resource.create({
            "service.name": agent_name,
        }))
        provider.add_span_processor(HostedDimensions())
        provider.add_span_processor(BatchSpanProcessor(AzureMonitorTraceExporter(connection_string=connection)))
        trace.set_tracer_provider(provider)
    hosted_server(agent_name).run()


if __name__ == "__main__":
    main()
