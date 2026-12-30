"""Tests de API del módulo de Promociones.

Cubre:
- Gate del módulo: sin módulo → 403 en GET y POST /api/cupones/.
- CRUD básico con módulo activo.
- Endpoint público de validación (/api/public/<slug>/cupon/).
- Integración en checkout: cupón % reduce el total del pedido.
"""
from __future__ import annotations

import datetime
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from apps.accounts.models import Membership, Modulo, TenantModulo
from apps.accounts.tests.factories import TenantFactory, UserFactory
from apps.catalog.tests.factories import CategoriaFactory, ColeccionFactory, ItemFactory
from apps.promociones.models import Cupon

from .factories import CuponFactory

User = get_user_model()


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _auth_client(user: User) -> APIClient:
    client = APIClient()
    resp = client.post(
        "/api/auth/token/", {"username": user.username, "password": "pass1234"}, format="json"
    )
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {resp.data['access']}")
    return client


def _activar_modulo(tenant, clave: str = "promociones") -> None:
    modulo, _ = Modulo.objects.get_or_create(
        clave=clave,
        defaults={"nombre": clave, "precio_addon": 0},
    )
    TenantModulo.objects.get_or_create(
        tenant=tenant, modulo=modulo, defaults={"activo": True}
    )


def _crear_usuario_owner(tenant) -> User:
    user = UserFactory()
    user.set_password("pass1234")
    user.save()
    Membership.objects.create(tenant=tenant, usuario=user, rol=Membership.Rol.OWNER)
    return user


# ---------------------------------------------------------------------------
# Gate del módulo
# ---------------------------------------------------------------------------

@pytest.mark.django_db
def test_cupon_list_sin_modulo_devuelve_403():
    tenant = TenantFactory()
    user = _crear_usuario_owner(tenant)
    client = _auth_client(user)
    resp = client.get("/api/cupones/")
    assert resp.status_code == 403
    assert "promociones" in resp.data["detail"].lower() or "módulo" in resp.data["detail"].lower()


@pytest.mark.django_db
def test_cupon_create_sin_modulo_devuelve_403():
    tenant = TenantFactory()
    user = _crear_usuario_owner(tenant)
    client = _auth_client(user)
    payload = {"codigo": "TEST", "tipo": "porcentaje", "valor": "10.00"}
    resp = client.post("/api/cupones/", payload, format="json")
    assert resp.status_code == 403


# ---------------------------------------------------------------------------
# CRUD con módulo activo
# ---------------------------------------------------------------------------

@pytest.mark.django_db
def test_cupon_create_con_modulo_activo():
    tenant = TenantFactory()
    _activar_modulo(tenant)
    user = _crear_usuario_owner(tenant)
    client = _auth_client(user)
    payload = {
        "codigo": "verano20",
        "tipo": "porcentaje",
        "valor": "20.00",
        "min_compra": "100.00",
    }
    resp = client.post("/api/cupones/", payload, format="json")
    assert resp.status_code == 201
    assert resp.data["codigo"] == "VERANO20"
    assert resp.data["activo"] is True


@pytest.mark.django_db
def test_cupon_list_con_modulo_activo():
    tenant = TenantFactory()
    _activar_modulo(tenant)
    CuponFactory(tenant=tenant)
    CuponFactory(tenant=tenant)
    user = _crear_usuario_owner(tenant)
    client = _auth_client(user)
    resp = client.get("/api/cupones/")
    assert resp.status_code == 200
    assert len(resp.data) == 2


@pytest.mark.django_db
def test_cupon_patch_campos_permitidos():
    tenant = TenantFactory()
    _activar_modulo(tenant)
    cupon = CuponFactory(tenant=tenant, codigo="OLD", valor=Decimal("10"))
    user = _crear_usuario_owner(tenant)
    client = _auth_client(user)
    resp = client.patch(f"/api/cupones/{cupon.id}/", {"valor": "15.00"}, format="json")
    assert resp.status_code == 200
    assert resp.data["valor"] == "15.00"


@pytest.mark.django_db
def test_cupon_patch_activo_ignorado_porque_no_esta_en_input():
    """activo no está en CuponUpdateInput, así que el PATCH no lo acepta."""
    tenant = TenantFactory()
    _activar_modulo(tenant)
    cupon = CuponFactory(tenant=tenant, activo=True)
    user = _crear_usuario_owner(tenant)
    client = _auth_client(user)
    resp = client.patch(f"/api/cupones/{cupon.id}/", {"activo": False}, format="json")
    # El campo se ignora (no está en el serializer), el cupon sigue activo.
    assert resp.status_code == 200
    cupon.refresh_from_db()
    assert cupon.activo is True


@pytest.mark.django_db
def test_cupon_delete():
    tenant = TenantFactory()
    _activar_modulo(tenant)
    cupon = CuponFactory(tenant=tenant)
    user = _crear_usuario_owner(tenant)
    client = _auth_client(user)
    resp = client.delete(f"/api/cupones/{cupon.id}/")
    assert resp.status_code == 204
    assert not Cupon.all_objects.filter(id=cupon.id).exists()


@pytest.mark.django_db
def test_cupon_detail_otro_tenant_devuelve_404():
    """Un dueño no puede ver/modificar cupones de otro negocio."""
    tenant1 = TenantFactory()
    tenant2 = TenantFactory()
    _activar_modulo(tenant1)
    _activar_modulo(tenant2)
    cupon_t2 = CuponFactory(tenant=tenant2)
    user = _crear_usuario_owner(tenant1)
    client = _auth_client(user)
    resp = client.patch(f"/api/cupones/{cupon_t2.id}/", {"valor": "99"}, format="json")
    assert resp.status_code == 404


# ---------------------------------------------------------------------------
# Validación pública
# ---------------------------------------------------------------------------

@pytest.mark.django_db
def test_public_cupon_validar_cupón_válido():
    tenant = TenantFactory()
    _activar_modulo(tenant)
    CuponFactory(tenant=tenant, codigo="PUB10", tipo=Cupon.Tipo.PORCENTAJE, valor=Decimal("10"))
    client = APIClient()
    resp = client.post(
        f"/api/public/{tenant.slug}/cupon/",
        {"codigo": "PUB10", "subtotal": "200.00"},
        format="json",
    )
    assert resp.status_code == 200
    assert resp.data["valido"] is True
    assert resp.data["descuento"] == "20.00"


@pytest.mark.django_db
def test_public_cupon_validar_vencido():
    tenant = TenantFactory()
    _activar_modulo(tenant)
    CuponFactory(
        tenant=tenant, codigo="VENC", expira=datetime.date(2020, 1, 1)
    )
    client = APIClient()
    resp = client.post(
        f"/api/public/{tenant.slug}/cupon/",
        {"codigo": "VENC", "subtotal": "100.00"},
        format="json",
    )
    assert resp.status_code == 200
    assert resp.data["valido"] is False


@pytest.mark.django_db
def test_public_cupon_sin_modulo_siempre_invalido():
    """Si el tenant no tiene el módulo, el endpoint responde valido=False en vez de error."""
    tenant = TenantFactory()
    CuponFactory(tenant=tenant, codigo="NOOP")
    client = APIClient()
    resp = client.post(
        f"/api/public/{tenant.slug}/cupon/",
        {"codigo": "NOOP", "subtotal": "100.00"},
        format="json",
    )
    assert resp.status_code == 200
    assert resp.data["valido"] is False


@pytest.mark.django_db
def test_public_cupon_negocio_inexistente():
    client = APIClient()
    resp = client.post(
        "/api/public/negocio-que-no-existe/cupon/",
        {"codigo": "X", "subtotal": "100"},
        format="json",
    )
    assert resp.status_code == 404


# ---------------------------------------------------------------------------
# Integración en checkout
# ---------------------------------------------------------------------------

@pytest.mark.django_db
@pytest.mark.usefixtures("negocios_completos")
def test_checkout_con_cupon_porcentaje_reduce_total():
    """Un cupón de 10% sobre $200 genera descuento=$20, total=$180."""
    tenant = TenantFactory()
    _activar_modulo(tenant)
    CuponFactory(tenant=tenant, codigo="CHEF10", tipo=Cupon.Tipo.PORCENTAJE, valor=Decimal("10"))

    coleccion = ColeccionFactory(tenant=tenant)
    categoria = CategoriaFactory(coleccion=coleccion, tenant=tenant)
    item = ItemFactory(tenant=tenant, categoria=categoria, precio=Decimal("200.00"))

    client = APIClient()
    payload = {
        "nombre_cliente": "Ana",
        "items": [{"item_id": item.id, "cantidad": 1}],
        "cupon_codigo": "CHEF10",
    }
    resp = client.post(f"/api/public/{tenant.slug}/pedidos/", payload, format="json")
    assert resp.status_code == 201
    assert resp.data["descuento"] == "20.00"
    assert resp.data["total"] == "180.00"
    assert resp.data["cupon_codigo"] == "CHEF10"


@pytest.mark.django_db
@pytest.mark.usefixtures("negocios_completos")
def test_checkout_con_cupon_invalido_rechaza():
    """Cupón vencido en checkout → ValidationError 400."""
    tenant = TenantFactory()
    _activar_modulo(tenant)
    CuponFactory(
        tenant=tenant, codigo="VIEJO", expira=datetime.date(2020, 1, 1)
    )

    coleccion = ColeccionFactory(tenant=tenant)
    categoria = CategoriaFactory(coleccion=coleccion, tenant=tenant)
    item = ItemFactory(tenant=tenant, categoria=categoria, precio=Decimal("100.00"))

    client = APIClient()
    payload = {
        "nombre_cliente": "Juan",
        "items": [{"item_id": item.id, "cantidad": 1}],
        "cupon_codigo": "VIEJO",
    }
    resp = client.post(f"/api/public/{tenant.slug}/pedidos/", payload, format="json")
    assert resp.status_code == 400


@pytest.mark.django_db
@pytest.mark.usefixtures("negocios_completos")
def test_checkout_sin_modulo_ignora_cupon_silenciosamente():
    """Si el tenant no tiene el módulo, el cupón se ignora y el total no cambia."""
    tenant = TenantFactory()
    # NO activamos el módulo
    CuponFactory(tenant=tenant, codigo="IGNORED")

    coleccion = ColeccionFactory(tenant=tenant)
    categoria = CategoriaFactory(coleccion=coleccion, tenant=tenant)
    item = ItemFactory(tenant=tenant, categoria=categoria, precio=Decimal("100.00"))

    client = APIClient()
    payload = {
        "nombre_cliente": "Luis",
        "items": [{"item_id": item.id, "cantidad": 1}],
        "cupon_codigo": "IGNORED",
    }
    resp = client.post(f"/api/public/{tenant.slug}/pedidos/", payload, format="json")
    assert resp.status_code == 201
    assert resp.data["descuento"] == "0.00"
    assert resp.data["total"] == "100.00"
    assert resp.data["cupon_codigo"] == ""
