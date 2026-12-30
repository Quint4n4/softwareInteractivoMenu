"""Lecturas del módulo de promociones (sin efectos secundarios)."""
from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal
from zoneinfo import ZoneInfo

from django.db.models import QuerySet
from django.utils import timezone
from rest_framework.exceptions import NotFound

from apps.accounts.models import Tenant

from apps.accounts.selectors import tenant_has_modulo
from apps.catalog.models import Item

from .models import Cupon, Oferta


def cupon_list(*, tenant: Tenant) -> QuerySet[Cupon]:
    """Lista todos los cupones del negocio, ordenados por fecha de creación desc."""
    return Cupon.all_objects.filter(tenant=tenant).order_by("-creado")


def cupon_get(*, tenant: Tenant, cupon_id: int) -> Cupon:
    """Devuelve el cupón por id. 404 si no existe o no pertenece al tenant."""
    try:
        return Cupon.all_objects.get(tenant=tenant, id=cupon_id)
    except Cupon.DoesNotExist:
        raise NotFound("Cupón no encontrado.")


# ------------------------------ Ofertas ------------------------------
@dataclass(frozen=True)
class OfertaVigente:
    precio: Decimal
    hasta: str | None  # "18:00", hora del negocio; None si dura todo el día
    segundos: int  # cuánto le queda


def oferta_list(*, tenant: Tenant) -> QuerySet[Oferta]:
    return Oferta.all_objects.filter(tenant=tenant).select_related("item", "tenant")


def oferta_get(*, tenant: Tenant, oferta_id: int) -> Oferta:
    try:
        return oferta_list(tenant=tenant).get(id=oferta_id)
    except Oferta.DoesNotExist:
        raise NotFound("Oferta no encontrada.")


def ahora_en(tenant: Tenant) -> datetime:
    return timezone.now().astimezone(ZoneInfo(tenant.zona_horaria))


def ofertas_vigentes(
    *, tenant: Tenant, items: Iterable[Item] | None = None
) -> dict[int, OfertaVigente]:
    """La oferta que aplica en este momento a cada producto, por id de producto.

    Es la única fuente del precio de oferta: la usan la página del cliente y el cobro.
    Si dos coinciden, gana la más barata. Con ``items`` se calcula sobre esos objetos
    (los que el pedido ya bloqueó) y solo para ellos.
    """
    if not tenant_has_modulo(tenant=tenant, clave="promociones"):
        return {}
    ahora = ahora_en(tenant)
    ofertas = Oferta.all_objects.filter(tenant=tenant, activo=True)
    propios: dict[int, Item] | None = None
    if items is None:
        ofertas = ofertas.select_related("item")
    else:
        propios = {it.id: it for it in items}
        ofertas = ofertas.filter(item_id__in=propios)
    vigentes: dict[int, OfertaVigente] = {}
    for o in ofertas.order_by("id"):
        fin = o.fin_vigente(ahora)
        if fin is None:
            continue
        precio = o.precio_para((propios[o.item_id] if propios is not None else o.item).precio)
        previa = vigentes.get(o.item_id)
        if precio is None or (previa and previa.precio <= precio):
            continue
        vigentes[o.item_id] = OfertaVigente(
            precio=precio,
            hasta=o.hora_fin.strftime("%H:%M") if o.hora_inicio and o.hora_fin else None,
            segundos=int((fin.astimezone(UTC) - ahora.astimezone(UTC)).total_seconds()),
        )
    return vigentes
