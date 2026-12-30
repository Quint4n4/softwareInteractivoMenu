"""Crea los planes iniciales, solo si todavía no hay ninguno.

Después se administran desde el panel de plataforma: este comando corre en cada
publicación y no debe revivir un plan borrado ni pisar un precio editado.

Uso:
    python manage.py seed_planes
"""
from __future__ import annotations

from decimal import Decimal
from typing import Any

from django.core.management.base import BaseCommand

from apps.accounts.models import Plan
from apps.accounts.services import plan_create

PLANES: list[dict[str, Any]] = [
    {"nombre": "Catálogo", "precio_base": Decimal("1990"),
     "descripcion": "Para vendedores: productos con carrito y pedido por WhatsApp, existencias y lista de pedidos.",
     "modulos": ["catalogo"]},
    {"nombre": "Menú digital", "precio_base": Decimal("1990"),
     "descripcion": "Para restaurantes: el cliente ve el menú desde la tarjeta de su mesa. Solo para ver, sin pedidos.",
     "modulos": ["menu"]},
    {"nombre": "Restaurante completo", "precio_base": Decimal("3990"),
     "descripcion": "Menú y pedidos desde la mesa, que llegan a la pantalla del restaurante. Incluye ventas, ticket por WhatsApp y cupones.",
     "modulos": ["menu", "pedidos", "promociones"]},
]


class Command(BaseCommand):
    help = "Crea los planes iniciales si no hay ninguno."

    def handle(self, *args: Any, **opts: Any) -> None:
        if not Plan.objects.exists():
            for p in PLANES:
                plan_create(**p)
        self.stdout.write(self.style.SUCCESS(f"Planes listos: {Plan.objects.count()}."))
