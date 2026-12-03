import re
import time
from collections.abc import AsyncGenerator, AsyncIterator, Awaitable, Callable
from contextvars import ContextVar
from dataclasses import dataclass, field

from ag_ui.core import BaseEvent, CustomEvent
from agent_framework import AgentContext, AgentMiddleware, AgentResponseUpdate
from agent_framework.observability import enable_instrumentation
from opentelemetry import trace
from opentelemetry.sdk.trace import ReadableSpan, Span, SpanProcessor, TracerProvider

from .settings import model_name

EVENT_NAME = "zava.telemetry.v1"
MAX_SPANS = 250
TOKEN_KEYS = ("input_tokens", "output_tokens", "cache_read.input_tokens")
LABEL = re.compile(r"^[A-Za-z0-9._:/ -]{1,120}$")


@dataclass
class Run:
    started_ns: int = field(default_factory=time.time_ns)
    spans: list[dict] = field(default_factory=list)
    span_ids: set[int] = field(default_factory=set)
    executors: dict[int, str] = field(default_factory=dict)
    senders: dict[int, str] = field(default_factory=dict)
    edges: set[tuple[str, str, int]] = field(default_factory=set)
    usage: dict[str, int] = field(default_factory=dict)
    dropped: int = 0
    outgoing: list[CustomEvent] = field(default_factory=list)
    remaining_text: int = 18000

    def offset_ms(self, instant: int | None) -> float | None:
        return round(max(0, instant - self.started_ns) / 1e6, 2) if instant is not None else None


current_run: ContextVar[Run | None] = ContextVar("demo_run", default=None)


def safe_label(value: object, default: str = "") -> str:
    return value if isinstance(value, str) and LABEL.fullmatch(value) else default


class RunSpanProcessor(SpanProcessor):
    def on_start(self, span: Span, parent_context=None) -> None:
        run = current_run.get()
        if run is None or span.context is None:
            return
        if len(run.span_ids) >= MAX_SPANS:
            run.dropped += 1
            return
        span_id = span.context.span_id
        run.span_ids.add(span_id)
        attributes = span.attributes or {}
        parent_id = span.parent.span_id if span.parent else None
        executor = safe_label(attributes.get("executor.id")) or run.executors.get(parent_id)
        if executor:
            run.executors[span_id] = executor
        if executor and span.name == "message.send":
            run.senders[span_id] = executor
        if executor and span.name.startswith("executor.process"):
            # MAF links actual deliveries to message.send spans; the static graph alone cannot prove a branch ran.
            for link in span.links:
                sender = run.senders.get(link.context.span_id)
                edge = (sender, executor, span_id)
                if sender and sender != executor and edge not in run.edges:
                    run.edges.add(edge)
                    run.outgoing.append(telemetry("edge", source=sender, target=executor))
        run.outgoing.append(telemetry("span_started", **self.details(span, run)))

    @staticmethod
    def details(span: Span | ReadableSpan, run: Run) -> dict:
        attributes = span.attributes or {}
        return {
            "id": f"{span.context.span_id:016x}",
            "parent": f"{span.parent.span_id:016x}" if span.parent else None,
            "name": safe_label(span.name, "span"),
            "operation": safe_label(attributes.get("gen_ai.operation.name")),
            "agent": safe_label(attributes.get("gen_ai.agent.name")),
            "tool": safe_label(attributes.get("gen_ai.tool.name")),
            "executor": run.executors.get(span.context.span_id),
            "startMs": run.offset_ms(span.start_time),
        }

    def on_end(self, span: ReadableSpan) -> None:
        run = current_run.get()
        if run is None or span.context is None:
            return
        attributes = span.attributes or {}
        operation = safe_label(attributes.get("gen_ai.operation.name"))
        counts = {}
        if operation in {"chat", "text_completion", "generate_content", "responses"}:
            for key in TOKEN_KEYS:
                count = attributes.get(f"gen_ai.usage.{key}")
                if type(count) is int and count >= 0:
                    run.usage[key] = run.usage.get(key, 0) + count
                    counts[key] = count
        if span.context.span_id not in run.span_ids:
            return
        detail = self.details(span, run)
        detail.update(
            status=span.status.status_code.name,
            endMs=run.offset_ms(span.end_time),
            ms=round(((span.end_time or 0) - (span.start_time or 0)) / 1e6, 1),
            usage=counts or None,
        )
        run.spans.append(detail)


class PublicStageOutput(AgentMiddleware):
    async def process(self, context: AgentContext, call_next: Callable[[], Awaitable[None]]) -> None:
        run = current_run.get()
        if context.stream and run is not None:
            participant = safe_label(context.agent.name, "agent")

            def project(update: AgentResponseUpdate) -> AgentResponseUpdate:
                for content in update.contents:
                    if content.type == "text" and content.text and run.remaining_text:
                        chunk = content.text[:run.remaining_text]
                        run.remaining_text -= len(chunk)
                        run.outgoing.append(telemetry("stageText", participant=participant, delta=chunk))
                return update

            context.stream_transform_hooks.append(project)
        await call_next()


def configure_telemetry() -> None:
    enable_instrumentation(enable_sensitive_data=False, enable_message_events=False)
    provider = TracerProvider()
    provider.add_span_processor(RunSpanProcessor())
    trace.set_tracer_provider(provider)


def telemetry(kind: str, **fields) -> CustomEvent:
    return CustomEvent(name=EVENT_NAME, value={"kind": kind, **fields})


async def observe(
    stream: AsyncGenerator[BaseEvent, None], demo: str, *, target: str | None = None, agent: str | None = None,
) -> AsyncIterator[BaseEvent]:
    run = Run()
    span = trace.get_tracer("zava.demo").start_span("demo.run")
    started = time.monotonic()
    terminal = False
    own_summary = False
    try:
        while True:
            token = current_run.set(run)
            try:
                with trace.use_span(span, end_on_exit=False):
                    event = await anext(stream)
            except StopAsyncIteration:
                break
            finally:
                current_run.reset(token)
            if terminal:
                continue
            event_type = event.type.value
            if event_type == "RUN_STARTED":
                yield event
                yield telemetry(
                    "start", demo=demo, agent=agent, target=target,
                    model=model_name() if target is None else None,
                    traceId=f"{span.get_span_context().trace_id:032x}",
                )
                continue
            for outgoing in run.outgoing:
                yield outgoing
            run.outgoing.clear()
            for completed in run.spans:
                yield telemetry("span", **completed)
            run.spans.clear()
            if isinstance(event, CustomEvent) and event.name == EVENT_NAME and event.value.get("kind") == "summary":
                own_summary = True
            if event_type in {"RUN_FINISHED", "RUN_ERROR"}:
                terminal = True
                if not own_summary:
                    yield telemetry(
                        "summary", ms=round((time.monotonic() - started) * 1000),
                        usage=run.usage or None, droppedSpans=run.dropped,
                    )
            if event_type == "ACTIVITY_SNAPSHOT" and event.activity_type == "executor":
                # The stock bridge includes executor data; do not expose internal payloads.
                event = event.model_copy(update={"content": {
                    key: event.content.get(key) for key in ("executor_id", "status")
                }})
            if event_type.startswith("REASONING"):
                continue
            if event_type == "MESSAGES_SNAPSHOT":
                event = event.model_copy(update={"messages": [item for item in event.messages if item.role != "reasoning"]})
            yield event
    finally:
        try:
            await stream.aclose()
        finally:
            span.end()
