"""Casos de uso del módulo de Promociones (escrituras).

Todos los servicios usan keyword-only args y siguen el patrón
acción+entidad: cupon_create, cupon_update, cupon_delete.
"""
from __future__ import annotations

import decimal
from decimal import Decimal
from typing import Any

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.accounts.models import Tenant

from apps.catalog.selectors import item_get

from .models import Cupon, Oferta

# ---------------------------------------------------------------------------
# Campos que NUNCA se pueden modificar desde el PATCH genérico.
# ---------------------------------------------------------------------------
_IMMUTABLE_FIELDS: frozenset[str] = frozenset(
    {"id", "tenant", "tenant_id", "creado", "actualizado", "activo", "usos"}
)


def cupon_create(
    *,
    tenant: Tenant,
    codigo: str,
    tipo: str,
    valor: Decimal,
    min_compra: Decimal = Decimal("0"),
    expira: Any = None,
    usos_max: int | None = None,
) -> Cupon:
    """Crea un cupón para el negocio.

    El código se normaliza a MAYÚSCULAS antes de guardarlo.
    Lanza ``ValidationError`` si ya existe un cupón con el mismo código en el tenant.
    """
    codigo_upper = codigo.strip().upper()
    if Cupon.all_objects.filter(tenant=tenant, codigo=codigo_upper).exists():
        raise ValidationError(
            {"codigo": "Ya existe un cupón con ese código en tu negocio."}
        )
    cupon = Cupon.all_objects.create(
        tenant=tenant,
        codigo=codigo_upper,
        tipo=tipo,
        valor=valor,
        min_compra=min_compra,
        expira=expira,
        usos_max=usos_max,
    )
    return cupon


def cupon_update(*, cupon: Cupon, **fields: Any) -> Cupon:
    """Actualiza campos permitidos de un cupón.

    Rechaza cualquier intento de tocar ``activo``, ``usos`` o campos de identidad.
    """
    bad = set(fields) & _IMMUTABLE_FIELDS
    if bad:
        raise ValidationError(
            f"No se pueden modificar los campos: {', '.join(sorted(bad))}."
        )

    # Normalizar código si viene en el PATCH.
    if "codigo" in fields:
        nuevo_codigo = fields["codigo"].strip().upper()
        if (
            Cupon.all_objects.filter(tenant=cupon.tenant, codigo=nuevo_codigo)
            .exclude(id=cupon.id)
            .exists()
        ):
            raise ValidationError(
                {"codigo": "Ya existe un cupón con ese código en tu negocio."}
            )
        fields["codigo"] = nuevo_codigo

    for attr, value in fields.items():
        setattr(cupon, attr, value)

    cupon.save(update_fields=[*fields.keys(), "actualizado"])
    return cupon


def cupon_delete(*, cupon: Cupon) -> None:
    """Elimina el cupón del negocio."""
    cupon.delete()


def cupon_set_activo(*, cupon: Cupon, activo: bool) -> Cupon:
    """Activa o desactiva un cupón. Endpoint explícito aparte del PATCH."""
    cupon.activo = activo
    cupon.save(update_fields=["activo", "actualizado"])
    return cupon


# ---------------------------------------------------------------------------
# Ofertas por producto
# ---------------------------------------------------------------------------

def oferta_guardar(*, tenant: Tenant, oferta: Oferta | None = None, **fields: Any) -> Oferta:
    """Crea la oferta o cambia una existente. Recibe el formulario completo."""
    item = item_get(tenant=tenant, item_id=fields.pop("item_id"))
    oferta = oferta or Oferta(tenant=tenant)
    oferta.item = item
    for attr, value in fields.items():
        setattr(oferta, attr, value)
    if item.precio <= 0 or oferta.precio_para(item.precio) is None:
        raise ValidationError(
            {"valor": f"El precio de oferta debe ser menor al normal (${item.precio})."}
        )
    oferta.save()
    return oferta


def oferta_set_activo(*, oferta: Oferta, activo: bool) -> Oferta:
    oferta.activo = activo
    oferta.save(update_fields=["activo", "actualizado"])
    return oferta


def oferta_delete(*, oferta: Oferta) -> None:
    oferta.delete()


# ---------------------------------------------------------------------------
# Validación de cupón (sin efecto, para el endpoint público de pre-check)
# ---------------------------------------------------------------------------

def cupon_validar(
    *,
    tenant: Tenant,
    codigo: str,
    subtotal: Decimal,
) -> dict[str, Any]:
    """Valida un cupón SIN incrementar usos ni modificar nada.

    Devuelve un dict con ``valido``, ``descuento``, ``codigo`` y ``mensaje``.
    Usado por el endpoint público POST /api/public/<slug>/cupon/.
    """
    codigo_upper = codigo.strip().upper()
    resultado_invalido: dict[str, Any] = {
        "valido": False,
        "descuento": "0.00",
        "codigo": codigo_upper,
        "mensaje": "Cupón inválido o vencido.",
    }

    try:
        cupon = Cupon.all_objects.get(tenant=tenant, codigo=codigo_upper)
    except Cupon.DoesNotExist:
        return resultado_invalido

    error = _validar_cupon(cupon=cupon, subtotal=subtotal)
    if error:
        return {**resultado_invalido, "mensaje": error}

    descuento = _calcular_descuento(cupon=cupon, subtotal=subtotal)
    return {
        "valido": True,
        "descuento": str(descuento),
        "codigo": cupon.codigo,
        "mensaje": "Cupón válido.",
    }


# ---------------------------------------------------------------------------
# Aplicar cupón en checkout (llamado desde orders.services.pedido_create)
# ---------------------------------------------------------------------------

@transaction.atomic
def cupon_aplicar(
    *,
    tenant: Tenant,
    codigo: str,
    subtotal: Decimal,
) -> tuple[Cupon, Decimal]:
    """Aplica un cupón e incrementa ``usos`` de forma atómica.

    Returns:
        Tupla ``(cupon, descuento)`` donde ``descuento`` es el valor a restar
        del subtotal.

    Raises:
        ``ValidationError`` si el cupón no es válido (no existe, expirado,
        inactivo, subtotal insuficiente o usos agotados).
    """
    codigo_upper = codigo.strip().upper()

    # select_for_update evita race conditions al incrementar usos.
    try:
        cupon = Cupon.all_objects.select_for_update().get(
            tenant=tenant, codigo=codigo_upper
        )
    except Cupon.DoesNotExist:
        raise ValidationError("Cupón inválido o vencido.")

    error = _validar_cupon(cupon=cupon, subtotal=subtotal)
    if error:
        raise ValidationError("Cupón inválido o vencido.")

    descuento = _calcular_descuento(cupon=cupon, subtotal=subtotal)

    Cupon.all_objects.filter(id=cupon.id).update(usos=cupon.usos + 1)
    cupon.refresh_from_db(fields=["usos"])

    return cupon, descuento


# ---------------------------------------------------------------------------
# Helpers privados
# ---------------------------------------------------------------------------

def _validar_cupon(*, cupon: Cupon, subtotal: Decimal) -> str | None:
    """Valida las reglas del cupón. Devuelve mensaje de error o None si es válido."""
    if not cupon.activo:
        return "El cupón no está activo."

    hoy = timezone.localdate()
    if cupon.expira is not None and cupon.expira < hoy:
        return "El cupón ha expirado."

    if subtotal < cupon.min_compra:
        return f"El subtotal mínimo para este cupón es {cupon.min_compra}."

    if cupon.usos_max is not None and cupon.usos >= cupon.usos_max:
        return "El cupón ha alcanzado su límite de usos."

    return None


def _calcular_descuento(*, cupon: Cupon, subtotal: Decimal) -> Decimal:
    """Calcula el descuento. Nunca supera el subtotal. Siempre 2 decimales."""
    if cupon.tipo == Cupon.Tipo.PORCENTAJE:
        descuento = (subtotal * cupon.valor / Decimal("100")).quantize(
            Decimal("0.01"), rounding=decimal.ROUND_HALF_UP
        )
    else:  # MONTO
        descuento = min(cupon.valor, subtotal).quantize(
            Decimal("0.01"), rounding=decimal.ROUND_HALF_UP
        )
    return descuento
