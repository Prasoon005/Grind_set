"""Tiny in-process push channel: tells a user's open tabs that something changed.

Only a {"type": ...} nudge is sent; the browser then refetches over the normal authenticated API,
so no private data travels here. Single-process only (fine for the free tier); the UI also polls.
"""

import asyncio
import logging
import uuid
from collections import defaultdict

from fastapi import WebSocket

log = logging.getLogger("grindset.realtime")
MAX_SOCKETS_PER_USER = 5

_sockets: dict[uuid.UUID, list[WebSocket]] = defaultdict(list)
_loop: asyncio.AbstractEventLoop | None = None


async def register(user_id: uuid.UUID, ws: WebSocket) -> None:
    global _loop
    _loop = asyncio.get_running_loop()
    _sockets[user_id].append(ws)
    while len(_sockets[user_id]) > MAX_SOCKETS_PER_USER:
        await _sockets[user_id].pop(0).close()


def unregister(user_id: uuid.UUID, ws: WebSocket) -> None:
    if ws in _sockets.get(user_id, []):
        _sockets[user_id].remove(ws)
    if not _sockets.get(user_id):
        _sockets.pop(user_id, None)


async def _send(user_id: uuid.UUID, kind: str) -> None:
    for ws in list(_sockets.get(user_id, [])):
        try:
            await ws.send_json({"type": kind})
        except Exception:  # noqa: BLE001 - a dead tab must not break the request that notified it
            unregister(user_id, ws)


def notify(user_id: uuid.UUID, kind: str) -> None:
    """Safe to call from sync request handlers (which run in worker threads)."""
    if _loop is None or _loop.is_closed() or not _sockets.get(user_id):
        return
    asyncio.run_coroutine_threadsafe(_send(user_id, kind), _loop)
