from pathlib import Path

from agent_framework import (
    AggregatingSkillsSource, ClassSkill, FileSkillsSource, InlineSkill,
    InMemorySkillsSource, SkillFrontmatter, SkillsProvider,
)


class PreparationWindows(ClassSkill):
    """Reusable schedule guide for event organizers."""

    def __init__(self) -> None:
        super().__init__(frontmatter=SkillFrontmatter(
            name="janelas-preparacao", description="Horários disponíveis para preparar e testar um evento.",
        ))

    @property
    def instructions(self) -> str:
        return "Leia o recurso janelas e informe as opções, sem afirmar que a sala foi reservada."

    @property
    @ClassSkill.resource(description="Janelas de preparação disponíveis na demo.")
    def janelas(self) -> str:
        return "Os testes de sala ocorrem de segunda a sexta das 9h às 11h ou das 14h às 16h. Reserve 30 minutos para áudio e vídeo. A agenda é fictícia."


def demo_skills():
    accessibility = InlineSkill(
        frontmatter=SkillFrontmatter(name="acessibilidade-evento", description="Recursos de participação em eventos híbridos."),
        instructions="Abra a referência recursos antes de sugerir medidas de acessibilidade.",
    )

    @accessibility.resource(description="Checklist de acessibilidade para evento híbrido.")
    def recursos() -> str:
        return "Habilite legendas, teste o áudio remoto e compartilhe materiais acessíveis com antecedência. Confirme se a rota até a sala é acessível."

    return SkillsProvider(AggregatingSkillsSource([
        FileSkillsSource(Path(__file__).with_name("skills")),
        InMemorySkillsSource([accessibility, PreparationWindows()]),
    ]))
