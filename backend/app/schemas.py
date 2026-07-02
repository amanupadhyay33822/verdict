from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr

from .models import OrderStatus, Role


# ---------- Auth ----------
class RegisterRequest(BaseModel):
    email: EmailStr
    password: str
    role: Role


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    token: str
    role: Role


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    email: EmailStr
    role: Role


# ---------- Stores ----------
class StoreCreate(BaseModel):
    name: str
    latitude: float
    longitude: float


class StoreOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    manager_id: int
    latitude: float
    longitude: float


# ---------- Products ----------
class ProductCreate(BaseModel):
    store_id: int
    name: str
    price: float
    stock_quantity: int


class ProductUpdate(BaseModel):
    name: str | None = None
    price: float | None = None
    stock_quantity: int | None = None


class ProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    store_id: int
    name: str
    price: float
    stock_quantity: int


# ---------- Orders ----------
class OrderItemIn(BaseModel):
    product_id: int
    quantity: int


class OrderCreate(BaseModel):
    customer_latitude: float
    customer_longitude: float
    items: list[OrderItemIn]


class OrderItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    product_id: int
    quantity: int


class OrderItemDetailed(OrderItemOut):
    product_name: str
    price: float


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    customer_id: int
    store_id: int
    delivery_rider_id: int | None
    total_amount: float
    status: OrderStatus
    customer_lat: float
    customer_lng: float
    created_at: datetime
    items: list[OrderItemDetailed] = []


class StatusUpdate(BaseModel):
    status: OrderStatus
