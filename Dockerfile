FROM python:3.13-slim
COPY --from=ghcr.io/astral-sh/uv:0.11.7 /uv /usr/local/bin/uv
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONUTF8=1 DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=1 DEMO_AZURE_AUTH=managed-identity
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev
COPY backend ./backend
EXPOSE 8088
CMD ["/app/.venv/bin/python", "-m", "backend.hosted"]
