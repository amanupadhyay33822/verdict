from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .database import Base, SessionLocal, engine
from .models import Product
from .redis_client import redis_client
from .routers import auth, delivery, orders, products, stores, ws
from .routers.products import stock_key


def _seed_redis_stock() -> None:
    """Re-mirror DB stock into Redis on boot (Redis may have been flushed/restarted)."""
    db = SessionLocal()
    try:
        for product in db.query(Product).all():
            redis_client.set(stock_key(product.id), product.stock_quantity)
    finally:
        db.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    try:
        redis_client.ping()
        _seed_redis_stock()
    except Exception as exc:  # pragma: no cover - surfaced at startup for visibility
        print(f"[warning] Redis unavailable at startup: {exc}")
    yield


app = FastAPI(title="Verdict — Dark Store Delivery API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(stores.router)
app.include_router(products.router)
app.include_router(orders.router)
app.include_router(delivery.router)
app.include_router(ws.router)


@app.get("/api/health")
def health():
    try:
        redis_client.ping()
        redis_ok = True
    except Exception:
        redis_ok = False
    return {"status": "ok", "redis": redis_ok}
