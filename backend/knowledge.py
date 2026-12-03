import re
import unicodedata
from functools import lru_cache
from pathlib import Path
from typing import Annotated

from agent_framework import tool

DIRECTORY = Path(__file__).with_name("knowledge_base")
STOP_WORDS = set("a o as os de do da e em por para meu minha qual que um uma como quais".split())
INTERNAL = ("acessos.md", "despesas.md", "fornecedores.md", "indicadores.md")
AFTER_SALES = ("devolucoes.md", "entregas.md", "garantia.md")


def terms(text: str) -> set[str]:
    plain = unicodedata.normalize("NFKD", text.lower()).encode("ascii", "ignore").decode()
    return set(re.findall(r"[a-z0-9]{2,}", plain)) - STOP_WORDS


@lru_cache
def index(files: tuple[str, ...]):
    return [(name, text, terms(text)) for name in files
            if (text := (DIRECTORY / name).read_text(encoding="utf-8").strip())]


def retrieve(pergunta: str, files: tuple[str, ...]) -> list[dict[str, str]]:
    query = terms(pergunta)
    ranked = sorted(index(files), key=lambda row: -len(query & row[2]))
    return [{"fonte": filename, "trecho": text} for filename, text, words in ranked[:2] if query & words]


def _consultar_politica(pergunta: Annotated[str, "Termos sobre despesas, acessos, fornecedores ou indicadores"]) -> list[dict[str, str]]:
    """Recupera trechos citáveis do manual interno fictício; lista vazia significa sem evidência."""
    return retrieve(pergunta, INTERNAL)


def new_policy_tool():
    return tool(name="consultar_politica")(_consultar_politica)


consultar_politica = new_policy_tool()


@tool(name="consultar_politica")
def consultar_politica_pos_venda(pergunta: Annotated[str, "Termos da pergunta sobre políticas Zava"]) -> list[dict[str, str]]:
    """Recupera trechos citáveis do manual de pós-venda fictício."""
    return retrieve(pergunta, AFTER_SALES)
