"""Crea (idempotente) los módulos de la plataforma: lo que un plan puede incluir.

Uso:
    python manage.py seed_modulos
"""
from __future__ import annotations

from decimal import Decimal
from typing import Any

from django.core.management.base import BaseCommand

from apps.accounts.models import Modulo

# (clave, nombre, descripción, precio al año si se contrata como extra)
MODULOS: list[tuple[str, str, str, str]] = [
    (Modulo.Clave.MENU, "Menú digital",
     "El cliente ve la carta en su celular. El negocio cambia platillos, precios, fotos y agotados.", "0"),
    (Modulo.Clave.PEDIDOS, "Pedidos en restaurante",
     "El cliente pide desde su mesa y la orden llega a la pantalla del negocio, con ventas y ticket por WhatsApp.", "2000"),
    (Modulo.Clave.CATALOGO, "Catálogo con WhatsApp",
     "Tienda con carrito: el pedido llega por WhatsApp y queda en el panel, con existencias.", "199"),
    (Modulo.Clave.PROMOCIONES, "Cupones y ofertas",
     "Códigos de descuento y ofertas por día y hora.", "590"),
]


class Command(BaseCommand):
    help = "Crea los módulos de la plataforma."

    def handle(self, *args: Any, **opts: Any) -> None:
        for clave, nombre, descripcion, precio in MODULOS:
            Modulo.objects.get_or_create(clave=clave, defaults={
                "nombre": nombre, "descripcion": descripcion, "precio_addon": Decimal(precio)})
        self.stdout.write(self.style.SUCCESS(f"Módulos listos: {Modulo.objects.count()}."))
