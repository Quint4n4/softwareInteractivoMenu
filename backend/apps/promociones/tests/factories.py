"""Factories para el módulo de Promociones."""
from __future__ import annotations

import datetime
from decimal import Decimal

import factory

from apps.accounts.tests.factories import TenantFactory
from apps.promociones.models import Cupon


class CuponFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Cupon

    tenant = factory.SubFactory(TenantFactory)
    codigo = factory.Sequence(lambda n: f"DESC{n:03d}")
    tipo = Cupon.Tipo.PORCENTAJE
    valor = Decimal("10.00")
    activo = True
    min_compra = Decimal("0.00")
    expira = None
    usos_max = None
    usos = 0
