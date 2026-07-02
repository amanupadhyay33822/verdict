-- ============================================================
--  Verdict — Dark Store Delivery Platform
--  Reference database schema (SQLite dialect)
--
--  This file is a human-readable reference. The authoritative
--  schema lives in the Alembic migration:
--    backend/migrations/versions/*_initial_schema.py
--  Apply it with:  cd backend && alembic upgrade head
-- ============================================================

CREATE TABLE users (
    id            INTEGER      NOT NULL PRIMARY KEY,
    email         VARCHAR      NOT NULL,
    password_hash VARCHAR      NOT NULL,
    role          VARCHAR(14)  NOT NULL   -- CUSTOMER | STORE_MANAGER | DELIVERY_RIDER
);
CREATE UNIQUE INDEX ix_users_email ON users (email);

CREATE TABLE dark_stores (
    id         INTEGER NOT NULL PRIMARY KEY,
    name       VARCHAR NOT NULL,
    manager_id INTEGER NOT NULL,
    latitude   FLOAT   NOT NULL,
    longitude  FLOAT   NOT NULL,
    FOREIGN KEY (manager_id) REFERENCES users (id)
);

CREATE TABLE products (
    id             INTEGER NOT NULL PRIMARY KEY,
    store_id       INTEGER NOT NULL,
    name           VARCHAR NOT NULL,
    price          FLOAT   NOT NULL,
    stock_quantity INTEGER NOT NULL,
    FOREIGN KEY (store_id) REFERENCES dark_stores (id)
);
CREATE INDEX ix_products_name ON products (name);

CREATE TABLE orders (
    id                INTEGER      NOT NULL PRIMARY KEY,
    customer_id       INTEGER      NOT NULL,
    store_id          INTEGER      NOT NULL,
    delivery_rider_id INTEGER,                 -- nullable until a rider accepts
    total_amount      FLOAT        NOT NULL,
    status            VARCHAR(10)  NOT NULL,    -- PLACED | PACKING | DISPATCHED | DELIVERED
    customer_lat      FLOAT        NOT NULL,
    customer_lng      FLOAT        NOT NULL,
    created_at        DATETIME     NOT NULL,
    FOREIGN KEY (customer_id)       REFERENCES users (id),
    FOREIGN KEY (store_id)          REFERENCES dark_stores (id),
    FOREIGN KEY (delivery_rider_id) REFERENCES users (id)
);

CREATE TABLE order_items (
    id         INTEGER NOT NULL PRIMARY KEY,
    order_id   INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    quantity   INTEGER NOT NULL,
    FOREIGN KEY (order_id)   REFERENCES orders (id),
    FOREIGN KEY (product_id) REFERENCES products (id)
);
