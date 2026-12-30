"""Modelo Cupon: cupones de descuento del negocio (módulo Cupones)."""
from __future__ import annotations

from django.db import models

from apps.core.models import TenantModel


class Cupon(TenantModel):
    """Cupón de descuento asociado a un negocio (tenant).

    El código se normaliza a MAYÚSCULAS en el servicio antes de guardar.
    La unicidad se garantiza a nivel BD por ``unique_together``.
    """

    class Tipo(models.TextChoices):
        PORCENTAJE = "porcentaje", "Porcentaje (%)"
        MONTO = "monto", "Monto fijo"

    codigo = models.CharField(
        max_length=30,
        help_text="Código del cupón (se guarda en MAYÚSCULAS).",
    )
    tipo = models.CharField(
        max_length=10,
        choices=Tipo.choices,
        default=Tipo.PORCENTAJE,
    )
    valor = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        help_text="Porcentaje (0-100) o monto fijo a descontar.",
    )
    activo = models.BooleanField(default=True)
    min_compra = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=0,
        help_text="Subtotal mínimo para que el cupón aplique.",
    )
    expira = models.DateField(
        null=True,
        blank=True,
        help_text="Fecha de expiración (inclusive). Vacío = sin expiración.",
    )
    usos_max = models.PositiveIntegerField(
        null=True,
        blank=True,
        help_text="Límite de usos totales. Vacío = ilimitado.",
    )
    usos = models.PositiveIntegerField(
        default=0,
        help_text="Usos acumulados (se incrementa atómicamente al canjear).",
    )

    class Meta:
        unique_together = ("tenant", "codigo")
        ordering = ["-creado"]

    def __str__(self) -> str:
        return f"{self.codigo} ({self.tenant})"
