from agent_framework.devui import serve

from .app import AGENTS, WORKFLOWS


def main() -> None:
    entities = [factory() for factory in (*AGENTS.values(), *WORKFLOWS.values())]
    serve(entities=entities, host="127.0.0.1", port=8080, auto_open=False, instrumentation_enabled=True)


if __name__ == "__main__":
    main()
