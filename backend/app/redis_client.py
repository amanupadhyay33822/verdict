import json

import redis
import redis.asyncio as aioredis

from .config import settings

# Synchronous client — used inside normal REST endpoints for locking and publishing.
redis_client = redis.from_url(settings.redis_url, decode_responses=True)


def store_channel(store_id: int) -> str:
    return f"store:{store_id}:orders"


def order_lock_key(store_id: int) -> str:
    return f"lock:order:store:{store_id}"


def publish_new_order(store_id: int, payload: dict) -> None:
    """Push a newly placed order to any WebSocket subscribers for the store."""
    redis_client.publish(store_channel(store_id), json.dumps(payload, default=str))


def get_async_redis() -> aioredis.Redis:
    """Async client — used by the WebSocket layer to subscribe to Pub/Sub."""
    return aioredis.from_url(settings.redis_url, decode_responses=True)
