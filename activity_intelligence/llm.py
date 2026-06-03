from __future__ import annotations

import http.client
import json
import logging
import os
import time
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from typing import Any, Protocol

from activity_collector.config import LLMSettings


logger = logging.getLogger("activity_intelligence.llm")


class LLMConfigurationError(RuntimeError):
    pass


class LLMRequestError(RuntimeError):
    pass


class AgentPlanningError(RuntimeError):
    pass


@dataclass(frozen=True)
class ChatMessage:
    role: str
    content: str | None = None
    tool_call_id: str | None = None
    tool_calls: list[dict[str, Any]] = field(default_factory=list)

    def to_openai(self) -> dict[str, Any]:
        payload: dict[str, Any] = {"role": self.role}
        if self.content is not None:
            payload["content"] = self.content
        if self.tool_call_id is not None:
            payload["tool_call_id"] = self.tool_call_id
        if self.tool_calls:
            payload["tool_calls"] = self.tool_calls
        return payload


@dataclass(frozen=True)
class LLMResponse:
    message: ChatMessage
    raw: dict[str, Any]


class LLMClient(Protocol):
    model: str

    def complete(self, messages: list[ChatMessage], tools: list[dict[str, Any]] | None = None) -> LLMResponse:
        ...


class OpenAICompatibleClient:
    def __init__(self, settings: LLMSettings):
        self.settings = settings
        self.model = settings.model
        if not settings.model:
            raise LLMConfigurationError("LLM model is not configured. Set llm.model or ACTIVITY_LLM_MODEL.")
        if not settings.base_url:
            raise LLMConfigurationError("LLM base_url is not configured. Set llm.base_url or ACTIVITY_LLM_BASE_URL.")
        self.api_key = os.getenv(settings.api_key_env)
        logger.info(
            "llm auth resolved provider=%s model=%s base_url=%s api_key_env=%s api_key_present=%s api_key_preview=%s",
            settings.provider,
            settings.model,
            _safe_url(settings.base_url),
            settings.api_key_env,
            bool(self.api_key),
            _mask_secret(self.api_key),
        )
        if not self.api_key:
            raise LLMConfigurationError(
                f"LLM API key is missing. Set environment variable {settings.api_key_env}, "
                "or change llm.api_key_env / ACTIVITY_LLM_API_KEY_ENV."
            )

    def complete(self, messages: list[ChatMessage], tools: list[dict[str, Any]] | None = None) -> LLMResponse:
        body: dict[str, Any] = {
            "model": self.model,
            "messages": [message.to_openai() for message in messages],
            "temperature": self.settings.temperature,
        }
        if tools:
            body["tools"] = tools
            body["tool_choice"] = "auto"

        url = self.settings.base_url.rstrip("/") + "/chat/completions"
        request_data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        logger.info(
            "llm request start provider=openai_compatible model=%s url=%s messages=%s tools=%s bytes=%s timeout_sec=%s",
            self.model,
            _safe_url(url),
            len(messages),
            len(tools or []),
            len(request_data),
            self.settings.timeout_sec,
        )
        request = urllib.request.Request(
            url,
            data=request_data,
            headers={
                "Authorization": f"Bearer {self.api_key}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        started = time.monotonic()
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        try:
            with opener.open(request, timeout=self.settings.timeout_sec) as response:
                response_data = response.read()
                elapsed = time.monotonic() - started
                logger.info(
                    "llm request finished status=%s elapsed_sec=%.2f response_bytes=%s",
                    response.status,
                    elapsed,
                    len(response_data),
                )
                payload = json.loads(response_data.decode("utf-8"))
        except urllib.error.HTTPError as exc:
            elapsed = time.monotonic() - started
            detail = exc.read().decode("utf-8", errors="replace")
            logger.exception("llm http error status=%s elapsed_sec=%.2f detail_preview=%s", exc.code, elapsed, detail[:1000])
            raise LLMRequestError(f"LLM HTTP {exc.code}: {detail[:1000]}") from exc
        except urllib.error.URLError as exc:
            elapsed = time.monotonic() - started
            logger.exception("llm url error elapsed_sec=%.2f reason=%s", elapsed, exc.reason)
            raise LLMRequestError(f"LLM request failed: {exc.reason}") from exc
        except http.client.RemoteDisconnected as exc:
            elapsed = time.monotonic() - started
            logger.exception("llm remote disconnected elapsed_sec=%.2f request_bytes=%s", elapsed, len(request_data))
            raise LLMRequestError("LLM remote closed the connection without response; request may be too large or upstream timed out") from exc
        except TimeoutError as exc:
            elapsed = time.monotonic() - started
            logger.exception("llm request timed out elapsed_sec=%.2f timeout_sec=%s", elapsed, self.settings.timeout_sec)
            raise LLMRequestError("LLM request timed out") from exc
        except json.JSONDecodeError as exc:
            elapsed = time.monotonic() - started
            logger.exception("llm response json decode failed elapsed_sec=%.2f", elapsed)
            raise LLMRequestError("LLM response is not valid JSON") from exc

        try:
            raw_message = payload["choices"][0]["message"]
        except (KeyError, IndexError, TypeError) as exc:
            raise LLMRequestError(f"Unexpected LLM response shape: {payload}") from exc

        message = ChatMessage(
            role=str(raw_message.get("role", "assistant")),
            content=raw_message.get("content"),
            tool_calls=list(raw_message.get("tool_calls") or []),
        )
        return LLMResponse(message=message, raw=payload)


def build_chat_model(settings: LLMSettings) -> Any:
    provider = settings.provider.strip().lower()
    if provider not in {"openai", "openai_compatible", "openai-compatible"}:
        if provider == "anthropic":
            raise LLMConfigurationError("Anthropic provider is reserved but not implemented yet; use openai_compatible.")
        raise LLMConfigurationError(f"Unsupported LLM provider: {settings.provider}")
    if not settings.model:
        raise LLMConfigurationError("LLM model is not configured. Set llm.model or ACTIVITY_LLM_MODEL.")
    if not settings.base_url:
        raise LLMConfigurationError("LLM base_url is not configured. Set llm.base_url or ACTIVITY_LLM_BASE_URL.")
    api_key = os.getenv(settings.api_key_env)
    logger.info(
        "llm auth resolved provider=%s model=%s base_url=%s api_key_env=%s api_key_present=%s api_key_preview=%s max_retries=%s",
        settings.provider,
        settings.model,
        _safe_url(settings.base_url),
        settings.api_key_env,
        bool(api_key),
        _mask_secret(api_key),
        settings.max_retries,
    )
    if not api_key:
        raise LLMConfigurationError(
            f"LLM API key is missing. Set environment variable {settings.api_key_env}, "
            "or change llm.api_key_env / ACTIVITY_LLM_API_KEY_ENV."
        )
    try:
        import httpx
        from langchain_openai import ChatOpenAI
    except ImportError as exc:
        raise LLMConfigurationError("LangChain dependencies are not installed. Run pip install -r requirements.txt.") from exc
    http_client = httpx.Client(trust_env=False, timeout=settings.timeout_sec)
    return ChatOpenAI(
        model=settings.model,
        api_key=api_key,
        base_url=settings.base_url,
        temperature=settings.temperature,
        timeout=settings.timeout_sec,
        max_retries=settings.max_retries,
        http_client=http_client,
    )


def build_llm_client(settings: LLMSettings) -> LLMClient:
    provider = settings.provider.strip().lower()
    if provider in {"openai", "openai_compatible", "openai-compatible"}:
        return OpenAICompatibleClient(settings)
    if provider == "anthropic":
        raise LLMConfigurationError("Anthropic provider is reserved but not implemented yet; use openai_compatible.")
    raise LLMConfigurationError(f"Unsupported LLM provider: {settings.provider}")


def _safe_url(url: str) -> str:
    return url.split("?", 1)[0]


def _mask_secret(value: str | None) -> str:
    if not value:
        return "<missing>"
    if len(value) <= 8:
        return "<set>"
    return f"{value[:4]}...{value[-4:]}"
