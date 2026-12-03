import os
from functools import lru_cache
from pathlib import Path

from agent_framework.foundry import FoundryChatClient
from azure.identity.aio import AzureCliCredential, ManagedIdentityCredential
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")


@lru_cache
def credential():
    if os.getenv("DEMO_AZURE_AUTH") == "managed-identity":
        return ManagedIdentityCredential()
    return AzureCliCredential(process_timeout=60, subscription=os.getenv("AZURE_SUBSCRIPTION_ID") or None)


def project_endpoint() -> str:
    return os.environ["FOUNDRY_PROJECT_ENDPOINT"].rstrip("/")


def model_name() -> str | None:
    return os.getenv("FOUNDRY_MODEL") or os.getenv("AZURE_AI_MODEL_DEPLOYMENT_NAME") or None


def new_chat_client() -> FoundryChatClient:
    model = model_name()
    if not os.getenv("FOUNDRY_PROJECT_ENDPOINT") or not model:
        raise RuntimeError("Configure FOUNDRY_PROJECT_ENDPOINT e FOUNDRY_MODEL para habilitar a inferência.")
    return FoundryChatClient(project_endpoint=project_endpoint(), model=model, credential=credential())


@lru_cache
def chat_client() -> FoundryChatClient:
    return new_chat_client()
