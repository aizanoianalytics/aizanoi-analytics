"""Base market data provider interface and common utilities."""
from __future__ import annotations

import abc
import random
import time
import urllib.error
from typing import Any, Callable, TypeVar

T = TypeVar("T")


def retry_with_backoff(
    func: Callable[[], T],
    max_retries: int = 3,
    base_delay: float = 1.0,
    max_delay: float = 15.0,
    jitter: bool = True,
    retryable_exceptions: tuple[type[Exception], ...] = (Exception,),
    is_final: Callable[[Exception], bool] = lambda exc: False,
) -> T:
    """Execute a callable with bounded exponential backoff and jitter.

    ``is_final`` names answers that asking again cannot change.
    """
    attempt = 0
    while True:
        try:
            return func()
        except retryable_exceptions as exc:
            attempt += 1
            if attempt > max_retries or is_final(exc):
                raise exc
            delay = min(base_delay * (2 ** (attempt - 1)), max_delay)
            if jitter:
                delay = delay * (0.5 + random.random())
            time.sleep(delay)


def is_final_http_error(exc: Exception) -> bool:
    """True for client errors such as 400, 403 or Binance's 418 ban; not for timeouts and rate limits."""
    return isinstance(exc, urllib.error.HTTPError) and 400 <= exc.code < 500 and exc.code not in (408, 425, 429)


MAX_RETRY_AFTER_SECONDS = 120.0


def retry_after_seconds(raw: str | None, default: float) -> float:
    """Seconds to wait for a 429, capped: one answer must not hold the update lock for hours."""
    try:
        seconds = float(raw) if raw else default
    except (TypeError, ValueError):
        seconds = default
    return min(max(seconds, 0.0), MAX_RETRY_AFTER_SECONDS) if seconds == seconds else default


class BaseProvider(abc.ABC):
    """Abstract interface for upstream financial market data providers."""

    name: str = "base"
    price_basis: str = "exchange-close"  # 'adjusted-close' | 'exchange-close'

    @abc.abstractmethod
    def fetch_history(
        self,
        symbol: str,
        start_ts: int,
        end_ts: int,
        interval: str = "1d",
    ) -> list[dict[str, Any]]:
        """Fetch historical close price observations between start_ts and end_ts.

        Returns list of normalized observations: [{'t': int, 'c': float}, ...]
        sorted ascending by timestamp without duplicates.
        """
        raise NotImplementedError

    @abc.abstractmethod
    def fetch_batch_quotes(self, symbols: list[str]) -> dict[str, float]:
        """Fetch current indicative prices for a batch of symbols.

        Returns mapping of symbol -> current price.
        """
        raise NotImplementedError
