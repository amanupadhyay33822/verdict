from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..database import get_db
from ..deps import require_role
from ..models import DarkStore, Order, OrderStatus, Role, User
from ..schemas import OrderOut, StoreCreate, StoreOut
from .orders import serialize_order

router = APIRouter(prefix="/api/stores", tags=["stores"])


@router.post("", response_model=StoreOut, status_code=status.HTTP_201_CREATED)
def create_store(
    payload: StoreCreate,
    db: Session = Depends(get_db),
    manager: User = Depends(require_role(Role.STORE_MANAGER)),
):
    store = DarkStore(
        name=payload.name,
        manager_id=manager.id,
        latitude=payload.latitude,
        longitude=payload.longitude,
    )
    db.add(store)
    db.commit()
    db.refresh(store)
    return store


@router.get("", response_model=list[StoreOut])
def list_my_stores(
    db: Session = Depends(get_db),
    manager: User = Depends(require_role(Role.STORE_MANAGER)),
):
    return db.scalars(
        select(DarkStore).where(DarkStore.manager_id == manager.id)
    ).all()


@router.get("/{store_id}/orders", response_model=list[OrderOut])
def store_orders(
    store_id: int,
    db: Session = Depends(get_db),
    manager: User = Depends(require_role(Role.STORE_MANAGER)),
):
    store = db.get(DarkStore, store_id)
    if not store:
        raise HTTPException(status_code=404, detail="Store not found")
    if store.manager_id != manager.id:
        raise HTTPException(status_code=403, detail="Not your store")

    # Active orders = everything not yet delivered, newest first.
    orders = db.scalars(
        select(Order)
        .where(Order.store_id == store_id, Order.status != OrderStatus.DELIVERED)
        .options(selectinload(Order.items))
        .order_by(Order.created_at.desc())
    ).all()
    return [serialize_order(o, db) for o in orders]
