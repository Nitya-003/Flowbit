import json
import time
from dataclasses import dataclass
from typing import Any, Protocol

import httpx
from pydantic import BaseModel, ValidationError

from app.core.config import settings


class AIProviderError(Exception):
    def __init__(self, code: str, message: str, retryable: bool = False) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.retryable = retryable


@dataclass(frozen=True)
class AIProviderResult[T: BaseModel]:
    parsed: T
    provider: str
    model: str
    latency_ms: int
    prompt_tokens: int | None = None
    completion_tokens: int | None = None


class AIProvider(Protocol):
    @property
    def name(self) -> str: ...

    @property
    def model(self) -> str: ...

    def generate_structured[T: BaseModel](
        self,
        *,
        system_prompt: str,
        user_content: str,
        response_model: type[T],
        timeout_seconds: float,
    ) -> AIProviderResult[T]: ...


class OpenAICompatibleProvider:
    """Single server-side model provider reading API key & model name from env settings."""

    def __init__(
        self,
        *,
        api_key: str | None = None,
        model_name: str | None = None,
        base_url: str | None = None,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self._api_key = api_key if api_key is not None else settings.ai_api_key
        self._model_name = model_name or settings.ai_model
        self._base_url = (base_url or settings.ai_api_base_url).rstrip("/")
        self._transport = transport

    @property
    def name(self) -> str:
        return settings.ai_provider

    @property
    def model(self) -> str:
        return self._model_name

    def generate_structured[T: BaseModel](
        self,
        *,
        system_prompt: str,
        user_content: str,
        response_model: type[T],
        timeout_seconds: float,
    ) -> AIProviderResult[T]:
        if not self._api_key:
            raise AIProviderError(
                "AI_NOT_CONFIGURED",
                "AI_API_KEY is not configured on the server.",
                retryable=False,
            )

        schema = response_model.model_json_schema()
        body = {
            "model": self._model_name,
            "temperature": 0.2,
            "response_format": {
                "type": "json_schema",
                "json_schema": {
                    "name": response_model.__name__,
                    "strict": False,
                    "schema": schema,
                },
            },
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_content},
            ],
        }

        started = time.perf_counter()
        try:
            with httpx.Client(
                timeout=timeout_seconds,
                transport=self._transport,
            ) as client:
                resp = client.post(
                    f"{self._base_url}/chat/completions",
                    headers={
                        "Authorization": f"Bearer {self._api_key}",
                        "Content-Type": "application/json",
                    },
                    json=body,
                )
        except httpx.TimeoutException as exc:
            raise AIProviderError(
                "AI_TIMEOUT",
                "AI provider request timed out.",
                retryable=True,
            ) from exc
        except httpx.HTTPError as exc:
            raise AIProviderError(
                "AI_NETWORK_ERROR",
                "Unable to reach AI provider.",
                retryable=True,
            ) from exc

        latency_ms = int((time.perf_counter() - started) * 1000)

        if resp.status_code >= 500 or resp.status_code == 429:
            raise AIProviderError(
                "AI_PROVIDER_UNAVAILABLE",
                f"AI provider returned transient status {resp.status_code}.",
                retryable=True,
            )
        if resp.status_code >= 400:
            raise AIProviderError(
                "AI_PROVIDER_REJECTED",
                f"AI provider rejected request with status {resp.status_code}.",
                retryable=False,
            )

        try:
            payload = resp.json()
            raw_content = payload["choices"][0]["message"]["content"]
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise AIProviderError(
                "AI_INVALID_OUTPUT",
                "AI provider returned an unexpected response envelope.",
                retryable=True,
            ) from exc

        if not isinstance(raw_content, str) or not raw_content.strip():
            raise AIProviderError(
                "AI_EMPTY_RESPONSE",
                "AI provider returned an empty response.",
                retryable=True,
            )

        try:
            parsed_json = json.loads(raw_content)
        except json.JSONDecodeError as exc:
            raise AIProviderError(
                "AI_INVALID_OUTPUT",
                "AI output was not valid JSON.",
                retryable=True,
            ) from exc

        if not parsed_json:
            raise AIProviderError(
                "AI_EMPTY_RESPONSE",
                "AI output contained no structured data.",
                retryable=True,
            )

        try:
            validated = response_model.model_validate(parsed_json)
        except ValidationError as exc:
            raise AIProviderError(
                "AI_INVALID_OUTPUT",
                f"AI output failed schema validation: {exc.errors()[0]['msg']}",
                retryable=True,
            ) from exc

        usage = payload.get("usage") or {}
        return AIProviderResult(
            parsed=validated,
            provider=self.name,
            model=self.model,
            latency_ms=latency_ms,
            prompt_tokens=usage.get("prompt_tokens"),
            completion_tokens=usage.get("completion_tokens"),
        )


@dataclass(frozen=True)
class RecordedAICall:
    system_prompt: str
    user_content: str
    response_model_name: str
    timeout_seconds: float


class FakeAIProvider:
    """Deterministic test provider supporting canned payloads, timeouts, and call inspection."""

    def __init__(self, model_name: str = "fake-flowbit-1") -> None:
        self._model_name = model_name
        self.calls: list[RecordedAICall] = []
        self._queue: list[dict[str, Any] | Exception] = []

    @property
    def name(self) -> str:
        return "fake"

    @property
    def model(self) -> str:
        return self._model_name

    def enqueue_response(self, payload: dict[str, Any]) -> None:
        self._queue.append(payload)

    def enqueue_error(self, error: Exception) -> None:
        self._queue.append(error)

    def clear(self) -> None:
        self.calls.clear()
        self._queue.clear()

    def generate_structured[T: BaseModel](
        self,
        *,
        system_prompt: str,
        user_content: str,
        response_model: type[T],
        timeout_seconds: float,
    ) -> AIProviderResult[T]:
        self.calls.append(
            RecordedAICall(
                system_prompt=system_prompt,
                user_content=user_content,
                response_model_name=response_model.__name__,
                timeout_seconds=timeout_seconds,
            )
        )
        if not self._queue:
            raise AIProviderError(
                "AI_EMPTY_RESPONSE",
                "FakeAIProvider queue is empty.",
                retryable=False,
            )

        next_item = self._queue.pop(0)
        if isinstance(next_item, Exception):
            raise next_item

        if not next_item:
            raise AIProviderError(
                "AI_EMPTY_RESPONSE",
                "AI provider returned an empty response.",
                retryable=True,
            )

        try:
            validated = response_model.model_validate(next_item)
        except ValidationError as exc:
            raise AIProviderError(
                "AI_INVALID_OUTPUT",
                f"AI output failed schema validation: {exc.errors()[0]['msg']}",
                retryable=True,
            ) from exc

        return AIProviderResult(
            parsed=validated,
            provider=self.name,
            model=self.model,
            latency_ms=12,
            prompt_tokens=120,
            completion_tokens=64,
        )


def invoke_with_single_retry[T: BaseModel](
    provider: AIProvider,
    *,
    system_prompt: str,
    user_content: str,
    response_model: type[T],
    timeout_seconds: float,
    max_retries: int = 1,
) -> AIProviderResult[T]:
    """Execute provider call with at most `max_retries` (default 1) retry on retryable failures."""
    attempts = 0
    max_attempts = 1 + max(0, min(max_retries, 1))
    last_error: AIProviderError | None = None

    while attempts < max_attempts:
        attempts += 1
        try:
            return provider.generate_structured(
                system_prompt=system_prompt,
                user_content=user_content,
                response_model=response_model,
                timeout_seconds=timeout_seconds,
            )
        except AIProviderError as exc:
            last_error = exc
            if not exc.retryable or attempts >= max_attempts:
                raise
    assert last_error is not None
    raise last_error
