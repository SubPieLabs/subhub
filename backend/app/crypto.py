"""Argon2id password hashing, token hashing, and Fernet secret encryption."""
from __future__ import annotations

import base64
import hashlib
import os
from pathlib import Path
import secrets

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from cryptography.fernet import Fernet, InvalidToken

_ph = PasswordHasher(time_cost=2, memory_cost=65536, parallelism=2)


class SensitiveDataDecryptionError(RuntimeError):
    """Raised when encrypted secret material cannot be decrypted."""


def hash_password(password: str) -> str:
    return _ph.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _ph.verify(password_hash, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def needs_rehash(password_hash: str) -> bool:
    try:
        return _ph.check_needs_rehash(password_hash)
    except InvalidHashError:
        return True


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_session_token() -> str:
    return secrets.token_urlsafe(32)


def generate_mcp_token() -> tuple[str, str]:
    raw = "sh_live_" + secrets.token_urlsafe(32)
    return raw, raw[:14]


def _derive_fernet_key(raw: str) -> bytes:
    stripped = raw.strip()
    try:
        decoded = base64.urlsafe_b64decode(stripped.encode("ascii"))
        if len(decoded) == 32:
            return stripped.encode("ascii")
    except (ValueError, UnicodeEncodeError):
        pass
    digest = hashlib.sha256(stripped.encode("utf-8")).digest()
    return base64.urlsafe_b64encode(digest)


def load_or_create_fernet(configured_key: str, data_dir: Path) -> Fernet:
    """Use SUBHUB_SECRET_KEY if provided; otherwise persist a random 0600 key in data_dir."""
    if configured_key and configured_key.strip():
        return Fernet(_derive_fernet_key(configured_key))
    key_file = data_dir / ".secret_key"
    data_dir.mkdir(parents=True, exist_ok=True)
    if key_file.exists():
        raw = key_file.read_text(encoding="ascii").strip()
        if raw:
            return Fernet(_derive_fernet_key(raw))
    generated = Fernet.generate_key().decode("ascii")
    tmp_path = key_file.with_suffix(".tmp")
    flags = os.O_WRONLY | os.O_CREAT | os.O_TRUNC
    fd = os.open(str(tmp_path), flags, 0o600)
    try:
        with os.fdopen(fd, "w", encoding="ascii") as handle:
            handle.write(generated)
    except BaseException:
        tmp_path.unlink(missing_ok=True)
        raise
    os.replace(tmp_path, key_file)
    try:
        os.chmod(key_file, 0o600)
    except OSError:
        # Windows ACLs differ from POSIX chmod bits.
        pass
    return Fernet(generated.encode("ascii"))


_fernet_instance: Fernet | None = None


def configure_cipher(configured_key: str, data_dir: Path) -> None:
    global _fernet_instance
    _fernet_instance = load_or_create_fernet(configured_key, data_dir)


def _cipher() -> Fernet:
    if _fernet_instance is None:
        raise RuntimeError("Cipher not initialized. Call configure_cipher() during startup.")
    return _fernet_instance


def encrypt_string(plaintext: str) -> str:
    return _cipher().encrypt(plaintext.encode("utf-8")).decode("ascii")


def decrypt_string_strict(ciphertext: str) -> str:
    try:
        return _cipher().decrypt(ciphertext.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError, UnicodeEncodeError) as exc:
        raise SensitiveDataDecryptionError("Stored secret decryption failed") from exc
