# Verdict — Dark Store Delivery Platform

A full-stack quick-commerce ("dark store") app implementing the three role workflows:
**Store Manager**, **Customer**, and **Delivery Rider** — with JWT auth, Redis-backed
inventory locking to prevent overselling, and a real-time order board powered by Redis
Pub/Sub over WebSockets.

## Tech stack

| Layer     | Choice                                              |
|-----------|-----------------------------------------------------|
| Frontend  | React 18 + Vite + React Router                      |
| Backend   | FastAPI (Python 3.13) + SQLAlchemy 2.0              |
| Database  | SQLite (file-based, zero setup)                     |
| Cache/RT  | Redis 7 — inventory locking + Pub/Sub for live orders |
| Auth      | JWT (PyJWT) + bcrypt password hashing               |

## Architecture at a glance

```
Customer places order ──► POST /api/orders
                            │  1. acquire Redis lock  (lock:order:store:{id})
                            │  2. atomic Redis DECRBY on stock:{product}  ── prevents overselling
                            │  3. write Order + OrderItems to SQLite
                            │  4. PUBLISH to  store:{id}:orders
                            ▼
Store Manager dashboard ◄── WS /ws/stores/{id}/live-orders  (SUBSCRIBE) ── order appears instantly
```

- **Inventory locking:** stock is mirrored into Redis (`stock:{product_id}`). Order
  placement takes a per-store Redis lock, then uses atomic `DECRBY` as the oversell
  guard; if any line item is short, all decrements roll back and the order is rejected
  (HTTP 409). The DB stays in sync as the source of truth and is re-mirrored on startup.
- **Real-time:** each placed order is published to a Redis channel; the WebSocket
  endpoint subscribes and forwards new orders to the connected manager's board.

---

## Prerequisites

- Docker Desktop (for Redis) — or a local Redis on `localhost:6379`
- Python 3.11+
- Node 18+

## 1. Start Redis

```bash
docker compose up -d
# verify:  docker exec verdict-redis redis-cli ping   ->  PONG
```

## 2. Backend

```bash
cd backend
python -m venv .venv
# Windows:  .venv\Scripts\activate       macOS/Linux:  source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env            # optional; sensible defaults are built in

# Create the database schema (see "Database schema & migrations" below):
alembic upgrade head

# (optional) seed demo accounts + sample inventory — see "Demo accounts":
python seed.py

uvicorn app.main:app --reload --port 8000
```

- API root: http://localhost:8000
- Interactive docs (Swagger UI): http://localhost:8000/docs
- OpenAPI schema: http://localhost:8000/openapi.json
- Health: http://localhost:8000/api/health

> The app also calls `create_all()` on startup, so it runs even if you skip
> `alembic upgrade head`. Alembic is the authoritative, version-controlled path.

## 3. Frontend

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

The frontend defaults to `http://localhost:8000` / `ws://localhost:8000`. Override via
`frontend/.env` (see `.env.example`) if the backend runs elsewhere.

---

## Using the app

The UI routes by the logged-in user's role (register with the desired role, then log in):

- **Store Manager** (`/manager`): create a dark store, add/inspect inventory, and watch
  the **Live Orders** board update in real time. Cycle each order
  `PLACED → Pack Order → Dispatch Order`.
- **Customer** (`/shop`): search products, add to cart with `+ / −` counters, then
  **Confirm Order** on the checkout screen (simulated delivery coordinates).
- **Delivery Rider** (`/rider`): see the **Available Pool** of `DISPATCHED` orders,
  **Accept** one, then **Mark as Delivered**.

Tip: open the Manager dashboard and the Customer app in two browser windows/profiles to
see an order pop onto the live board the instant it's placed.

---

## API reference

### Auth & onboarding
| Method | Path                 | Body / notes |
|--------|----------------------|--------------|
| POST   | `/api/auth/register` | `{ email, password, role }` — role ∈ `CUSTOMER`/`STORE_MANAGER`/`DELIVERY_RIDER` |
| POST   | `/api/auth/login`    | `{ email, password }` → `{ token, role }` |
| GET    | `/api/auth/me`       | current user (Bearer token) |

### Store manager
| Method | Path                          | Notes |
|--------|-------------------------------|-------|
| POST   | `/api/stores`                 | create dark store `{ name, latitude, longitude }` |
| GET    | `/api/stores`                 | list my stores |
| POST   | `/api/products`               | `{ store_id, name, price, stock_quantity }` |
| PATCH  | `/api/products/{id}`          | edit name/price/stock |
| GET    | `/api/stores/{id}/orders`     | active (non-delivered) orders for the store |
| PATCH  | `/api/orders/{id}/status`     | `{ status: "PACKING" }` or `"DISPATCHED"` |
| WS     | `/ws/stores/{id}/live-orders` | `?token=<JWT>`; pushes snapshot + new orders |

### Customer
| Method | Path                          | Notes |
|--------|-------------------------------|-------|
| GET    | `/api/products/search?q=milk` | filter products by name (public) |
| POST   | `/api/orders`                 | `{ customer_latitude, customer_longitude, items:[{product_id, quantity}] }` |
| GET    | `/api/orders/mine`            | my order history |

### Delivery rider
| Method | Path                                   | Notes |
|--------|----------------------------------------|-------|
| GET    | `/api/delivery/orders/available`       | orders in `DISPATCHED` state, unclaimed |
| GET    | `/api/delivery/orders/mine`            | orders I've accepted |
| PATCH  | `/api/delivery/orders/{id}/accept`     | claim a dispatched order |
| PATCH  | `/api/orders/{id}/deliver`             | `{ status: "DELIVERED" }` |

### Order lifecycle
`PLACED → PACKING → DISPATCHED → DELIVERED`
Manager drives `PLACED→PACKING→DISPATCHED`; rider drives the final `→DELIVERED`.
Illegal transitions are rejected with HTTP 400.

---

## API documentation

Two forms of **Swagger** documentation, plus a Postman collection:

| Form | Where |
|------|-------|
| **Swagger UI — live** | http://localhost:8000/docs while the backend runs (try requests directly) |
| **Swagger UI — standalone** | [`docs/swagger.html`](docs/swagger.html) — open in any browser; the OpenAPI 3.1 spec is embedded inline, no server needed |
| **Postman collection** | [`docs/Verdict.postman_collection.json`](docs/Verdict.postman_collection.json) |

In Swagger UI, click **Authorize** and paste a Bearer token from
`POST /api/auth/login` to call the protected endpoints.

The Postman collection covers all endpoints grouped by role and is **runnable
top-to-bottom**: each request's test script captures tokens and IDs
(`manager_token`, `store_id`, `product_id`, `order_id`, …) into collection
variables, so a fresh run walks the whole lifecycle. Set the `base_url` variable
if you're not on `localhost:8000`. The WebSocket stream is documented in the
collection description (Postman → New → WebSocket Request).

## Demo accounts

Run the seed script (`python seed.py`, from the backend setup above) to create
these accounts and some sample inventory. **All three share the password `123`.**

| Role | Email | Password |
|------|-------|----------|
| Store Manager | `manager@test.com` | `123` |
| Customer | `customer@test.com` | `123` |
| Delivery Rider | `rider@test.com` | `123` |

The seed also creates a dark store (**Indiranagar Hub**) owned by the manager,
stocked with Fresh Milk, Brown Bread, Farm Eggs, and Bananas — so the Customer
app has products to search the moment you log in.

## Data models

- **User** — id, email, password_hash, role
- **DarkStore** — id, name, manager_id → User, latitude, longitude
- **Product** — id, store_id → DarkStore, name, price, stock_quantity
- **Order** — id, customer_id, store_id, delivery_rider_id (nullable), total_amount,
  status, customer_lat, customer_lng, created_at
- **OrderItem** — id, order_id, product_id, quantity

## Database schema & migrations

Schema is managed with **Alembic** (SQLAlchemy migrations). The initial migration
under `backend/migrations/versions/` creates all five tables and indexes.

```bash
cd backend
alembic upgrade head       # apply all migrations (create schema)
alembic downgrade base     # drop everything back to empty
alembic revision --autogenerate -m "describe change"   # after editing models
```

A human-readable DDL reference is also checked in at
[`docs/schema.sql`](docs/schema.sql).

```
users ──< dark_stores ──< products ──< order_items >── orders
  │            (manager)                                  │
  └────────────── customer / delivery_rider ──────────────┘
```

## Notes & assumptions

- All items in a single order must belong to one dark store (an order maps to one store).
- Stock is decremented atomically at order time; the store's DB stock and the Redis
  mirror are kept consistent, and Redis is re-seeded from the DB on backend startup.
- `allow_origins=["*"]` CORS is enabled for easy local dev.
