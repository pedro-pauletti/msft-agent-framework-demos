from collections import defaultdict
from datetime import datetime, timedelta
from random import Random
from statistics import quantiles

RATES = {
    "demo-fast": {"input": 0.50, "output": 2.00, "source": "Tarifa fictícia"},
    "demo-balanced": {"input": 2.00, "output": 8.00, "source": "Tarifa fictícia"},
    "demo-reasoning": {"input": 4.00, "output": 16.00, "source": "Tarifa fictícia"},
}
AGENTS = (
    ("demo-onboarding", "Pessoas", "demo-fast", 48, 0.012, 820, 600, 160),
    ("demo-rastreio", "Logística", "demo-fast", 86, 0.008, 680, 500, 140),
    ("demo-despesas", "Finanças", "demo-balanced", 55, 0.015, 1580, 1300, 340),
    ("demo-central", "TI", "demo-balanced", 65, 0.024, 1840, 900, 410),
    ("demo-fornecedores", "Compras", "demo-reasoning", 24, 0.039, 3340, 2600, 840),
    ("demo-indicadores", "Dados", "demo-reasoning", 30, 0.017, 2850, 2100, 650),
)


def p95(values: list[int]) -> float | None:
    if not values:
        return None
    return quantiles(values, n=100, method="inclusive")[94] if len(values) > 1 else values[0]


def sample_fleet(first_period: datetime, since: datetime, as_of: datetime, step: timedelta) -> dict:
    rows = []
    latencies = []
    by_agent = defaultdict(list)
    all_samples = []
    period = first_period
    while period < as_of:
        fleet_samples = []
        for n, (agent, _, model, volume, failure, latency, typical_input, typical_output) in enumerate(AGENTS, start=1):
            durations = []
            errors = input_tokens = output_tokens = inferences = 0
            hour = period
            while hour < min(as_of, period + step):
                rng = Random(int(hour.timestamp()) + n)
                business = 1.35 if 11 <= hour.hour < 22 else 0.30
                weekday = 1 if hour.weekday() < 5 else 0.55
                end = min(as_of, hour + timedelta(hours=1))
                fraction = max(0, (end - max(hour, since)).total_seconds() / 3600)
                spike = hour.weekday() in (1, 3) and hour.hour in (14, 15) and agent == "demo-central"
                for _ in range(round(volume * business * weekday * fraction * rng.uniform(.72, 1.25))):
                    failed = rng.random() < failure * (3 if spike else 1)
                    errors += failed
                    durations.append(round(latency * rng.lognormvariate(.25 if spike else 0, .35)))
                    for _ in range(1 + (rng.random() < (0.65 if model == "demo-reasoning" else 0.20))):
                        inferences += 1
                        input_tokens += round(typical_input * rng.uniform(.45, 1.7))
                        output_tokens += round(typical_output * rng.uniform(.35, 1.8))
                hour += timedelta(hours=1)
            if not durations:
                continue
            rows.append({
                "period": period, "agent": agent, "model": model, "version": "1",
                "runs": len(durations), "successes": len(durations) - errors, "errors": errors,
                "input": input_tokens, "output": output_tokens, "measured": inferences,
                "inferences": inferences, "complete": inferences,
                "costInput": input_tokens, "costOutput": output_tokens,
            })
            latencies.append({"period": period, "agent": agent, "p95": p95(durations)})
            by_agent[agent].extend(durations)
            fleet_samples.extend(durations)
        if fleet_samples:
            latencies.append({"period": period, "p95": p95(fleet_samples)})
            all_samples.extend(fleet_samples)
        period += step
    latencies.extend({"agent": agent, "p95": p95(samples)} for agent, samples in by_agent.items())
    latencies.append({"p95": p95(all_samples)})
    return {
        "rows": rows, "latencies": latencies, "rates": RATES,
        "agents": [{"name": agent, "team": team, "version": "1", "status": "Simulado"}
                   for agent, team, *_ in AGENTS],
    }
