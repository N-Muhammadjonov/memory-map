"""Provider interface and offline adapters."""

from __future__ import annotations

from dataclasses import dataclass, field
import json
from threading import Event
from typing import Any, Callable, Iterator, Literal, Protocol
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener


@dataclass(frozen=True)
class AIMessage:
    role: Literal["system", "user", "assistant", "tool"]
    content: str
    untrusted: bool = False


@dataclass(frozen=True)
class ToolSpec:
    name: str
    description: str
    parameters: dict[str, Any]
    risk: Literal["read", "write"]


@dataclass(frozen=True)
class ToolCall:
    id: str
    name: str
    arguments: Any


@dataclass(frozen=True)
class AIEvent:
    type: str
    text: str = ""
    tool_call: ToolCall | None = None
    usage: dict[str, int] = field(default_factory=dict)
    error_code: str | None = None


@dataclass(frozen=True)
class ProviderConfig:
    name: str
    model: str = ""
    base_url: str = ""
    credential: Callable[[], str | None] = field(default=lambda: None, repr=False)


class AIProvider(Protocol):
    name: str

    def is_configured(self) -> bool: ...

    def test_connection(self) -> bool: ...

    def stream(
        self, messages: list[AIMessage], tools: list[ToolSpec], *,
        cancel_token: Event, max_output_tokens: int,
    ) -> Iterator[AIEvent]: ...


class NotConnectedProvider:
    name = "not_connected"

    def is_configured(self) -> bool:
        return False

    def test_connection(self) -> bool:
        return False

    def stream(self, messages, tools, *, cancel_token, max_output_tokens) -> Iterator[AIEvent]:
        yield AIEvent("error", error_code="not_connected")


class CloudAPIProvider(NotConnectedProvider):
    """Implement direct transport after verifying the selected provider's official contract."""

    def __init__(self, config: ProviderConfig) -> None:
        self.config = config
        self.name = config.name


class LocalOnly(HTTPRedirectHandler):
    def redirect_request(self, *_args, **_kwargs):
        return None


class LocalModelProvider(NotConnectedProvider):
    """OpenAI-compatible text streaming to an explicitly configured loopback model."""

    def __init__(self, config: ProviderConfig) -> None:
        self.config = config
        self.name = config.name
        self.opener = build_opener(ProxyHandler({}), LocalOnly())

    def endpoint(self, path: str) -> str | None:
        try:
            address = urlsplit(self.config.base_url)
            port = address.port
        except ValueError:
            return None
        if (address.scheme not in ("http", "https") or address.hostname not in ("127.0.0.1", "::1", "localhost")
                or address.username is not None or address.password is not None or address.query or address.fragment
                or address.path.rstrip("/") not in ("", "/v1")):
            return None
        host = "[::1]" if address.hostname == "::1" else "127.0.0.1"
        return f"{address.scheme}://{host}{':' + str(port) if port else ''}/v1/{path}"

    def is_configured(self) -> bool:
        return bool(self.config.model.strip() and self.endpoint("models"))

    def request(self, endpoint: str, body=None):
        headers = {"Content-Type": "application/json"}
        if key := self.config.credential():
            headers["Authorization"] = "Bearer " + key
        return self.opener.open(Request(endpoint, data=json.dumps(body).encode() if body is not None else None,
                                        headers=headers), timeout=6)

    def test_connection(self) -> bool:
        if not self.is_configured():
            return False
        try:
            with self.request(self.endpoint("models")) as response:
                models = json.loads(response.read(512 * 1024)).get("data", [])
                return any(isinstance(model, dict) and model.get("id") == self.config.model for model in models)
        except (OSError, ValueError, TypeError, AttributeError):
            return False

    def stream(self, messages, tools, *, cancel_token, max_output_tokens):
        if not self.is_configured():
            yield AIEvent("error", error_code="not_connected")
            return
        payload = {"model": self.config.model, "stream": True, "max_tokens": max_output_tokens,
                   "stream_options": {"include_usage": True}, "messages": [
                       {"role": message.role, "content": message.content} for message in messages
                   ]}
        usage = {}
        try:
            with self.request(self.endpoint("chat/completions"), payload) as response:
                while not cancel_token.is_set() and (line := response.readline(65_537)):
                    if len(line) > 65_536:
                        raise ValueError("Model event exceeds the size limit")
                    if not line.startswith(b"data:"):
                        continue
                    data = line[5:].strip()
                    if data == b"[DONE]":
                        yield AIEvent("done", usage=usage)
                        return
                    event = json.loads(data)
                    if event.get("error"):
                        raise ValueError("Model returned an error")
                    if isinstance(event.get("usage"), dict):
                        usage["output_tokens"] = event["usage"].get("completion_tokens", 0)
                    for choice in event.get("choices", []):
                        text = choice.get("delta", {}).get("content")
                        if isinstance(text, str) and text:
                            yield AIEvent("text_delta", text=text)
        except TimeoutError:
            yield AIEvent("error", error_code="timeout")
            return
        except (OSError, ValueError, TypeError, AttributeError):
            yield AIEvent("error", error_code="provider_error")
            return
        if not cancel_token.is_set():
            yield AIEvent("error", error_code="provider_error")
