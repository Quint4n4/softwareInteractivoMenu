"""Tests de servicios del módulo de Promociones.

Cubre:
- Cupón de porcentaje aplica descuento correcto.
- Cupón de monto fijo aplica descuento (sin superar subtotal).
- Cupón vencido es rechazado.
- Cupón inactivo es rechazado.
- Cupón con subtotal mínimo no cumplido es rechazado.
- Cupón con usos agotados es rechazado.
- cupon_create normaliza el código a mayúsculas.
- cupon_create rechaza código duplicado en el mismo tenant.
- cupon_validar devuelve dict correcto sin modificar usos.
- cupon_aplicar incrementa usos de forma atómica.
"""
from __future__ import annotations

import datetime
from decimal import Decimal

import pytest
from rest_framework.exceptions import ValidationError

from apps.accounts.tests.factories import TenantFactory
from apps.promociones.models import Cupon
from apps.promociones.services import (
    cupon_aplicar,
    cupon_create,
    cupon_update,
    cupon_validar,
)

from .factories import CuponFactory


# ---------------------------------------------------------------------------
# cupon_create
# ---------------------------------------------------------------------------

@pytest.mark.django_db
def test_cupon_create_normaliza_mayusculas():
    tenant = TenantFactory()
    cupon = cupon_create(
        tenant=tenant, codigo="desc10", tipo=Cupon.Tipo.PORCENTAJE, valor=Decimal("10")
    )
    assert cupon.codigo == "DESC10"


@pytest.mark.django_db
def test_cupon_create_rechaza_codigo_duplicado():
    tenant = TenantFactory()
    CuponFactory(tenant=tenant, codigo="PROMO1")
    with pytest.raises(ValidationError, match="código"):
        cupon_create(
            tenant=tenant, codigo="promo1", tipo=Cupon.Tipo.PORCENTAJE, valor=Decimal("5")
        )


@pytest.mark.django_db
def test_cupon_create_permite_mismo_codigo_en_diferente_tenant():
    t1 = TenantFactory()
    t2 = TenantFactory()
    CuponFactory(tenant=t1, codigo="COMPARTIDO")
    # No debe lanzar error en un tenant diferente
    cupon = cupon_create(
        tenant=t2, codigo="COMPARTIDO", tipo=Cupon.Tipo.MONTO, valor=Decimal("50")
    )
    assert cupon.codigo == "COMPARTIDO"


# ---------------------------------------------------------------------------
# cupon_validar (sin efectos secundarios)
# ---------------------------------------------------------------------------

@pytest.mark.django_db
def test_cupon_validar_porcentaje_calcula_descuento():
    tenant = TenantFactory()
    CuponFactory(tenant=tenant, codigo="DIEZ", tipo=Cupon.Tipo.PORCENTAJE, valor=Decimal("10"))
    resultado = cupon_validar(tenant=tenant, codigo="DIEZ", subtotal=Decimal("200"))
    assert resultado["valido"] is True
    assert resultado["descuento"] == "20.00"
    assert resultado["codigo"] == "DIEZ"


@pytest.mark.django_db
def test_cupon_validar_monto_fijo():
    tenant = TenantFactory()
    CuponFactory(tenant=tenant, codigo="FLAT50", tipo=Cupon.Tipo.MONTO, valor=Decimal("50"))
    resultado = cupon_validar(tenant=tenant, codigo="FLAT50", subtotal=Decimal("200"))
    assert resultado["valido"] is True
    assert resultado["descuento"] == "50.00"


@pytest.mark.django_db
def test_cupon_validar_monto_no_supera_subtotal():
    """El descuento de monto nunca puede superar el subtotal."""
    tenant = TenantFactory()
    CuponFactory(tenant=tenant, codigo="GRANDE", tipo=Cupon.Tipo.MONTO, valor=Decimal("500"))
    resultado = cupon_validar(tenant=tenant, codigo="GRANDE", subtotal=Decimal("100"))
    assert resultado["valido"] is True
    assert resultado["descuento"] == "100.00"


@pytest.mark.django_db
def test_cupon_validar_no_incrementa_usos():
    tenant = TenantFactory()
    cupon = CuponFactory(tenant=tenant, codigo="CHECK", usos=0)
    cupon_validar(tenant=tenant, codigo="CHECK", subtotal=Decimal("100"))
    cupon.refresh_from_db()
    assert cupon.usos == 0


@pytest.mark.django_db
def test_cupon_validar_vencido_invalido():
    tenant = TenantFactory()
    CuponFactory(
        tenant=tenant, codigo="VENCIDO", expira=datetime.date(2020, 1, 1)
    )
    resultado = cupon_validar(tenant=tenant, codigo="VENCIDO", subtotal=Decimal("100"))
    assert resultado["valido"] is False


@pytest.mark.django_db
def test_cupon_validar_inactivo_invalido():
    tenant = TenantFactory()
    CuponFactory(tenant=tenant, codigo="INACTIVO", activo=False)
    resultado = cupon_validar(tenant=tenant, codigo="INACTIVO", subtotal=Decimal("100"))
    assert resultado["valido"] is False


@pytest.mark.django_db
def test_cupon_validar_subtotal_minimo_no_cumplido():
    tenant = TenantFactory()
    CuponFactory(tenant=tenant, codigo="MINIMO", min_compra=Decimal("500"))
    resultado = cupon_validar(tenant=tenant, codigo="MINIMO", subtotal=Decimal("100"))
    assert resultado["valido"] is False


@pytest.mark.django_db
def test_cupon_validar_usos_agotados():
    tenant = TenantFactory()
    CuponFactory(tenant=tenant, codigo="AGOTADO", usos_max=3, usos=3)
    resultado = cupon_validar(tenant=tenant, codigo="AGOTADO", subtotal=Decimal("100"))
    assert resultado["valido"] is False


@pytest.mark.django_db
def test_cupon_validar_codigo_inexistente():
    tenant = TenantFactory()
    resultado = cupon_validar(tenant=tenant, codigo="NOEXISTE", subtotal=Decimal("100"))
    assert resultado["valido"] is False


# ---------------------------------------------------------------------------
# cupon_aplicar (con efectos secundarios — incrementa usos)
# ---------------------------------------------------------------------------

@pytest.mark.django_db
def test_cupon_aplicar_porcentaje_incrementa_usos():
    tenant = TenantFactory()
    cupon = CuponFactory(
        tenant=tenant, codigo="APPLY10", tipo=Cupon.Tipo.PORCENTAJE, valor=Decimal("10"), usos=0
    )
    _c, descuento = cupon_aplicar(tenant=tenant, codigo="APPLY10", subtotal=Decimal("300"))
    assert descuento == Decimal("30.00")
    cupon.refresh_from_db()
    assert cupon.usos == 1


@pytest.mark.django_db
def test_cupon_aplicar_invalido_lanza_validation_error():
    tenant = TenantFactory()
    CuponFactory(
        tenant=tenant, codigo="VENCIDO2", expira=datetime.date(2019, 12, 31)
    )
    with pytest.raises(ValidationError, match="inválido"):
        cupon_aplicar(tenant=tenant, codigo="VENCIDO2", subtotal=Decimal("100"))


@pytest.mark.django_db
def test_cupon_aplicar_case_insensitive():
    tenant = TenantFactory()
    CuponFactory(tenant=tenant, codigo="UPPER", tipo=Cupon.Tipo.MONTO, valor=Decimal("20"))
    _c, descuento = cupon_aplicar(tenant=tenant, codigo="upper", subtotal=Decimal("100"))
    assert descuento == Decimal("20")


# ---------------------------------------------------------------------------
# cupon_update
# ---------------------------------------------------------------------------

@pytest.mark.django_db
def test_cupon_update_rechaza_campo_activo():
    tenant = TenantFactory()
    cupon = CuponFactory(tenant=tenant)
    with pytest.raises(ValidationError, match="activo"):
        cupon_update(cupon=cupon, activo=False)


@pytest.mark.django_db
def test_cupon_update_normaliza_codigo():
    tenant = TenantFactory()
    cupon = CuponFactory(tenant=tenant, codigo="OLD")
    cupon_update(cupon=cupon, codigo="nuevo")
    cupon.refresh_from_db()
    assert cupon.codigo == "NUEVO"
