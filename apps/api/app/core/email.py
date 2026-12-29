from dataclasses import dataclass, field
from typing import Protocol


@dataclass(frozen=True)
class EmailMessage:
    to: str
    subject: str
    body: str
    kind: str
    metadata: dict[str, str] = field(default_factory=dict)


class EmailDispatcher(Protocol):
    def send(self, message: EmailMessage) -> None: ...


class RecordingEmailDispatcher:
    """Captures dispatched emails in memory for tests & local development inspection."""

    def __init__(self) -> None:
        self.sent: list[EmailMessage] = []

    def send(self, message: EmailMessage) -> None:
        self.sent.append(message)

    def clear(self) -> None:
        self.sent.clear()


email_dispatcher = RecordingEmailDispatcher()
