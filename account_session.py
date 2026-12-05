"""Keep the rotating Google credential in the platform's private credential store."""
from __future__ import annotations

import hashlib
import sys
from pathlib import Path
from typing import Protocol


class SessionStore(Protocol):
    def read(self) -> str | None: ...
    def write(self, value: str) -> None: ...
    def clear(self) -> None: ...


def session_slot(auth_url: str, vault_path: Path) -> str:
    scope = f"{auth_url.rstrip('/')}\0{vault_path.resolve()}"
    return hashlib.sha256(scope.encode()).hexdigest()


class DesktopSessionStore:
    name = "Google session"

    def __init__(self, auth_url: str, vault_path: Path, previous_path: Path | None = None):
        self.service = "Memory Map · " + session_slot(auth_url, vault_path)
        self.previous_service = "Memory Map · " + session_slot(auth_url, previous_path) if previous_path else None

    @staticmethod
    def _backend():
        # Select the platform backend directly so credentials cannot be saved
        # by a third-party keyring using unencrypted files.
        if sys.platform == "darwin":
            from keyring.backends.macOS import Keyring
        elif sys.platform == "win32":
            from keyring.backends.Windows import WinVaultKeyring

            backend = WinVaultKeyring()
            backend.persist = "local machine"
            return backend
        else:
            from keyring.backends.SecretService import Keyring
        return Keyring()

    def read(self) -> str | None:
        backend = self._backend()
        value = backend.get_password(self.service, self.name)
        if value is None and self.previous_service:
            value = backend.get_password(self.previous_service, self.name)
        return value

    def write(self, value: str) -> None:
        self._backend().set_password(self.service, self.name, value)

    def clear(self) -> None:
        backend = self._backend()
        for service in {self.service, self.previous_service} - {None}:
            if backend.get_password(service, self.name) is not None:
                backend.delete_password(service, self.name)
