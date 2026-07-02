from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import require_role
from ..models import DarkStore, Product, Role, User
from ..redis_client import redis_client
from ..schemas import ProductCreate, ProductOut, ProductUpdate

router = APIRouter(prefix="/api/products", tags=["products"])


def stock_key(product_id: int) -> str:
    return f"stock:{product_id}"


@router.post("", response_model=ProductOut, status_code=status.HTTP_201_CREATED)
def create_product(
    payload: ProductCreate,
    db: Session = Depends(get_db),
    manager: User = Depends(require_role(Role.STORE_MANAGER)),
):
    store = db.get(DarkStore, payload.store_id)
    if not store:
        raise HTTPException(status_code=404, detail="Store not found")
    if store.manager_id != manager.id:
        raise HTTPException(status_code=403, detail="Not your store")

    product = Product(
        store_id=payload.store_id,
        name=payload.name,
        price=payload.price,
        stock_quantity=payload.stock_quantity,
    )
    db.add(product)
    db.commit()
    db.refresh(product)

    # Mirror the authoritative stock into Redis so ordering can lock/decrement fast.
    redis_client.set(stock_key(product.id), product.stock_quantity)
    return product


@router.get("/search", response_model=list[ProductOut])
def search_products(
    q: str = Query("", description="Filter products by name (case-insensitive)"),
    db: Session = Depends(get_db),
):
    stmt = select(Product)
    if q:
        stmt = stmt.where(Product.name.ilike(f"%{q}%"))
    return db.scalars(stmt.order_by(Product.name)).all()


@router.patch("/{product_id}", response_model=ProductOut)
def update_product(
    product_id: int,
    payload: ProductUpdate,
    db: Session = Depends(get_db),
    manager: User = Depends(require_role(Role.STORE_MANAGER)),
):
    product = db.get(Product, product_id)
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    if product.store.manager_id != manager.id:
        raise HTTPException(status_code=403, detail="Not your store")

    if payload.name is not None:
        product.name = payload.name
    if payload.price is not None:
        product.price = payload.price
    if payload.stock_quantity is not None:
        product.stock_quantity = payload.stock_quantity
        redis_client.set(stock_key(product.id), product.stock_quantity)

    db.commit()
    db.refresh(product)
    return product
