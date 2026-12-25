"""Stable, non-sensitive application exceptions."""
from __future__ import annotations


class SubHubError(Exception):
    def __init__(self, message: str, status_code: int = 400, code: str = "error") -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


class ValidationError(SubHubError):
    def __init__(self, message: str) -> None:
        super().__init__(message, status_code=422, code="validation_error")


class NotFoundError(SubHubError):
    def __init__(self, message: str = "记录不存在") -> None:
        super().__init__(message, status_code=404, code="not_found")


class ConflictError(SubHubError):
    def __init__(self, message: str = "记录已更新，请刷新后重试") -> None:
        super().__init__(message, status_code=409, code="conflict")


class UnauthorizedError(SubHubError):
    def __init__(self, message: str = "请先登录") -> None:
        super().__init__(message, status_code=401, code="unauthorized")


class ForbiddenError(SubHubError):
    def __init__(self, message: str = "无权执行此操作") -> None:
        super().__init__(message, status_code=403, code="forbidden")
