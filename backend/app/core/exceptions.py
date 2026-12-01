"""Standardized custom exceptions for NeuroRoute AI."""

from typing import Any, Dict, Optional


class NeuroRouteException(Exception):
    """Base exception for all NeuroRoute domain errors."""

    def __init__(self, message: str, details: Optional[Dict[str, Any]] = None):
        super().__init__(message)
        self.message = message
        self.details = details or {}


class ProviderException(NeuroRouteException):
    """Raised when an AI model provider call fails."""
    pass


class BudgetExceededException(NeuroRouteException):
    """Raised when model, token, or cost budget limits are violated."""
    pass


class ToolExecutionException(NeuroRouteException):
    """Raised when external tool execution encounters fatal errors."""
    pass


class SecurityViolationException(NeuroRouteException):
    """Raised when unsafe code injection or unauthorized resource access is detected."""
    pass


class EscalationLimitException(NeuroRouteException):
    """Raised when max escalations loop boundary is reached."""
    pass

