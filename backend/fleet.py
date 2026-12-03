import asyncio
import json
import logging
import os
from datetime import datetime, timedelta, timezone
from typing import Literal
from uuid import UUID

from azure.ai.projects.aio import AIProjectClient
from azure.core.exceptions import AzureError
from azure.monitor.query import LogsQueryStatus
from azure.monitor.query.aio import LogsQueryClient
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError

from .fleet_sample import sample_fleet
from .settings import credential, project_endpoint

fleet_router = APIRouter()
logger = logging.getLogger(__name__)
QUERY = """
let spans = materialize(
    AppDependencies
    | where tostring(Properties["zava.foundry.project"]) == __PROJECT__
        and tostring(Properties["zava.run.destination"]) == "hosted"
    | extend op = tostring(Properties["gen_ai.operation.name"]),
             agent = tostring(Properties["zava.hosted.name"]),
             model = tostring(Properties["zava.hosted.model"]),
             version = tostring(Properties["zava.hosted.version"])
    | where isnotempty(agent) and op in ("invoke_agent", "chat", "text_completion", "generate_content", "responses")
    | extend input = tolong(Properties["gen_ai.usage.input_tokens"]),
             output = tolong(Properties["gen_ai.usage.output_tokens"]),
             isRun = op == "invoke_agent",
             period = bin(TimeGenerated, __STEP__)
    | project period, agent, model, version, input, output, isRun, Success, DurationMs
);
let calls = spans | where isRun and isnotnull(DurationMs);
union
    (spans
    | extend completeUsage = not(isRun) and isnotnull(input) and isnotnull(output)
    | summarize runs=countif(isRun), successes=countif(isRun and Success == true), errors=countif(isRun and Success == false),
                input=sumif(input, not(isRun)), output=sumif(output, not(isRun)),
                inferences=countif(not(isRun)), measured=countif(not(isRun) and (isnotnull(input) or isnotnull(output))),
                complete=countif(completeUsage), costInput=sumif(input, completeUsage), costOutput=sumif(output, completeUsage)
        by period, agent, model, version | extend rowType="usage"),
    (calls | summarize p95=percentile(DurationMs, 95) by period, agent | extend rowType="latency"),
    (calls | summarize p95=percentile(DurationMs, 95) by period | extend rowType="latency"),
    (calls | summarize p95=percentile(DurationMs, 95) by agent | extend rowType="latency"),
    (calls | summarize p95=percentile(DurationMs, 95) | extend rowType="latency")
"""


class TokenRate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    input: float = Field(ge=0, allow_inf_nan=False)
    output: float = Field(ge=0, allow_inf_nan=False)
    source: str = Field(min_length=1)


def model_rates() -> dict[str, TokenRate]:
    if not (rates := os.getenv("FLEET_TOKEN_RATES_JSON")):
        return {}
    try:
        return TypeAdapter(dict[str, TokenRate]).validate_json(rates)
    except ValidationError as exc:
        logger.warning("Invalid model token-rate configuration for the fleet")
        raise HTTPException(503, "FLEET_TOKEN_RATES_JSON contém tarifas inválidas.") from exc


@fleet_router.get("/fleet/agents")
async def inventory():
    agents = []
    if not os.getenv("FOUNDRY_PROJECT_ENDPOINT"):
        raise HTTPException(503, "Configure o endpoint do projeto para consultar os agentes hospedados.")
    try:
        async with asyncio.timeout(75):
            async with AIProjectClient(endpoint=project_endpoint(), credential=credential()) as client:
                async for agent in client.agents.list(kind="hosted", limit=50):
                    if len(agents) == 50:
                        return {"agents": agents, "truncated": True}
                    latest = agent.versions.latest
                    agents.append({"name": agent.name, "version": latest.version, "status": latest.status})
    except (AzureError, TimeoutError) as exc:
        logger.warning("Unable to list Foundry hosted agents: %s", type(exc).__name__)
        raise HTTPException(502, "Não foi possível consultar o inventário de agentes hospedados neste projeto.") from exc
    return {"agents": agents, "truncated": False}


@fleet_router.get("/fleet")
async def fleet(hours: Literal["24", "72", "168"] = "24", source: Literal["azure", "synthetic"] = "azure"):
    step = {"24": 1, "72": 3, "168": 6}[hours]
    as_of = datetime.now(timezone.utc)
    last_period = as_of.replace(hour=as_of.hour // step * step, minute=0, second=0, microsecond=0)
    since = as_of - timedelta(hours=int(hours))
    first_period = last_period - timedelta(hours=int(hours))
    window = {"source": source, "hours": int(hours), "stepHours": step, "since": since,
              "firstPeriod": first_period, "asOf": as_of}
    if source == "synthetic":
        return window | sample_fleet(first_period, since, as_of, timedelta(hours=step))
    if not os.getenv("FOUNDRY_PROJECT_ENDPOINT"):
        raise HTTPException(503, "Configure o endpoint do projeto para consultar telemetria real.")
    workspace = os.getenv("AZURE_MONITOR_WORKSPACE_ID")
    if not workspace:
        raise HTTPException(503, "Configure AZURE_MONITOR_WORKSPACE_ID para consultar telemetria real.")
    try:
        workspace = str(UUID(workspace))
    except ValueError as exc:
        raise HTTPException(503, "O workspace configurado deve ser um UUID.") from exc
    rates = model_rates()
    project = project_endpoint().rsplit("/", 1)[-1]
    query = QUERY.replace("__STEP__", f"{step}h").replace("__PROJECT__", json.dumps(project))
    try:
        async with LogsQueryClient(credential()) as client:
            response = await client.query_workspace(workspace, query, timespan=(since, as_of), server_timeout=30)
    except AzureError as exc:
        logger.warning("Unable to query Azure Monitor: %s", type(exc).__name__)
        raise HTTPException(502, "Não foi possível consultar Log Analytics. Verifique RBAC e conectividade.") from exc
    if response.status != LogsQueryStatus.SUCCESS:
        raise HTTPException(502, "Log Analytics retornou dados parciais.")
    rows, latencies = [], []
    usage_fields = ("period", "agent", "model", "version", "runs", "successes", "errors",
                    "input", "output", "measured", "inferences", "complete", "costInput", "costOutput")
    for table in response.tables:
        for row in table.rows:
            values = dict(zip(table.columns, row, strict=True))
            if values["rowType"] == "usage":
                rows.append({field: values[field] for field in usage_fields})
            else:
                latencies.append({field: values[field] for field in ("period", "agent", "p95") if values.get(field) is not None})
    return window | {"project": project, "rows": rows, "latencies": latencies, "rates": rates}
