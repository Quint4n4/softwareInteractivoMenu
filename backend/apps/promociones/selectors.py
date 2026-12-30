"""Lecturas del módulo de promociones (sin efectos secundarios)."""
from __future__ import annotations

from django.db.models import QuerySet
from rest_framework.exceptions import NotFound

from apps.accounts.models import Tenant

from .models import Cupon


def cupon_list(*, tenant: Tenant) -> QuerySet[Cupon]:
    """Lista todos los cupones del negocio, ordenados por fecha de creación desc."""
    return Cupon.all_objects.filter(tenant=tenant).order_by("-creado")


def cupon_get(*, tenant: Tenant, cupon_id: int) -> Cupon:
    """Devuelve el cupón por id. 404 si no existe o no pertenece al tenant."""
    try:
        return Cupon.all_objects.get(tenant=tenant, id=cupon_id)
    except Cupon.DoesNotExist:
        raise NotFound("Cupón no encontrado.")
