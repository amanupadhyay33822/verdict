"""Seed the database with the default demo accounts and sample inventory.

Idempotent — re-running skips anything that already exists.

Run from the backend/ directory:
    python seed.py

All demo accounts share the password below.
"""
from app.database import Base, SessionLocal, engine
from app.models import DarkStore, Product, Role, User
from app.redis_client import redis_client
from app.routers.products import stock_key
from app.security import hash_password

DEMO_PASSWORD = "123"

ACCOUNTS = [
    ("manager@test.com", Role.STORE_MANAGER),
    ("customer@test.com", Role.CUSTOMER),
    ("rider@test.com", Role.DELIVERY_RIDER),
]

SAMPLE_PRODUCTS = [
    ("Fresh Milk 1L", 60.0, 50),
    ("Brown Bread", 40.0, 30),
    ("Farm Eggs (6 pack)", 72.0, 25),
    ("Bananas 1kg", 55.0, 40),
]


def get_or_create_user(db, email, role):
    user = db.query(User).filter(User.email == email).first()
    if user:
        return user, False
    user = User(email=email, password_hash=hash_password(DEMO_PASSWORD), role=role)
    db.add(user)
    db.commit()
    db.refresh(user)
    return user, True


def main():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        users = {}
        for email, role in ACCOUNTS:
            user, created = get_or_create_user(db, email, role)
            users[role] = user
            print(f"[{'new' if created else 'ok '}] user  {email:<20} {role.value}")

        manager = users[Role.STORE_MANAGER]
        store = db.query(DarkStore).filter(DarkStore.manager_id == manager.id).first()
        if not store:
            store = DarkStore(
                name="Indiranagar Hub",
                manager_id=manager.id,
                latitude=12.9716,
                longitude=77.5946,
            )
            db.add(store)
            db.commit()
            db.refresh(store)
            print(f"[new] store '{store.name}' (#{store.id})")
        else:
            print(f"[ok ] store '{store.name}' (#{store.id})")

        for name, price, stock in SAMPLE_PRODUCTS:
            existing = (
                db.query(Product)
                .filter(Product.store_id == store.id, Product.name == name)
                .first()
            )
            if existing:
                print(f"[ok ] product '{name}'")
                continue
            product = Product(store_id=store.id, name=name, price=price, stock_quantity=stock)
            db.add(product)
            db.commit()
            db.refresh(product)
            try:
                redis_client.set(stock_key(product.id), product.stock_quantity)
            except Exception:
                pass  # Redis is optional for seeding; app re-syncs stock on startup.
            print(f"[new] product '{name}'  Rs {price}  x{stock}")

        print(f"\nDone. All demo accounts use the password: {DEMO_PASSWORD}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
