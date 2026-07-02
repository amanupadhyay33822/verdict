import asyncio
import json

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from starlette.concurrency import run_in_threadpool

from ..database import SessionLocal
from ..models import DarkStore, Order, OrderStatus, Role, User
from ..redis_client import get_async_redis, store_channel
from ..security import decode_access_token
from .orders import serialize_order

router = APIRouter(tags=["websocket"])


def _authorize(token: str, store_id: int) -> bool:
    """Validate the token belongs to the STORE_MANAGER who owns this store."""
    try:
        payload = decode_access_token(token)
        user_id = int(payload["sub"])
    except Exception:
        return False

    db = SessionLocal()
    try:
        user = db.get(User, user_id)
        store = db.get(DarkStore, store_id)
        return bool(
            user
            and store
            and user.role == Role.STORE_MANAGER
            and store.manager_id == user.id
        )
    finally:
        db.close()


def _active_orders_snapshot(store_id: int) -> list[dict]:
    db = SessionLocal()
    try:
        orders = (
            db.query(Order)
            .filter(Order.store_id == store_id, Order.status != OrderStatus.DELIVERED)
            .order_by(Order.created_at.desc())
            .all()
        )
        return [serialize_order(o, db) for o in orders]
    finally:
        db.close()


@router.websocket("/ws/stores/{store_id}/live-orders")
async def live_orders(websocket: WebSocket, store_id: int, token: str = Query(...)):
    authorized = await run_in_threadpool(_authorize, token, store_id)
    if not authorized:
        await websocket.close(code=4401)  # unauthorized
        return

    await websocket.accept()

    # Send the current active orders so the board is populated on connect.
    snapshot = await run_in_threadpool(_active_orders_snapshot, store_id)
    await websocket.send_text(
        json.dumps({"type": "snapshot", "orders": snapshot}, default=str)
    )

    redis = get_async_redis()
    pubsub = redis.pubsub()
    await pubsub.subscribe(store_channel(store_id))

    try:
        while True:
            message = await pubsub.get_message(
                ignore_subscribe_messages=True, timeout=1.0
            )
            if message and message.get("type") == "message":
                await websocket.send_text(
                    json.dumps({"type": "new_order", "order": json.loads(message["data"])})
                )
            else:
                # Yield control; also lets us notice client disconnects promptly.
                await asyncio.sleep(0.05)
    except WebSocketDisconnect:
        pass
    finally:
        await pubsub.unsubscribe(store_channel(store_id))
        await pubsub.aclose()
        await redis.aclose()
