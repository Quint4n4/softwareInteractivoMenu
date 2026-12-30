"""Descuentos del negocio (módulo Promociones): cupones y ofertas por producto."""
from __future__ import annotations

import datetime
from decimal import ROUND_HALF_UP, Decimal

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


def todos_los_dias() -> list[int]:
    return [0, 1, 2, 3, 4, 5, 6]


class Oferta(TenantModel):
    """Precio especial de un producto, ciertos días y a ciertas horas.

    Los días y las horas son los del negocio (``Tenant.zona_horaria``). Un horario que
    pasa de medianoche (20:00 a 02:00) pertenece al día en que empieza.
    """

    class Tipo(models.TextChoices):
        PORCENTAJE = "porcentaje", "Porcentaje (%)"
        PRECIO = "precio", "Precio de oferta"

    item = models.ForeignKey("catalog.Item", on_delete=models.CASCADE, related_name="ofertas")
    tipo = models.CharField(max_length=10, choices=Tipo.choices, default=Tipo.PORCENTAJE)
    valor = models.DecimalField(
        max_digits=10, decimal_places=2, help_text="Porcentaje (1-99) o el precio ya con descuento."
    )
    dias = models.JSONField(default=todos_los_dias, help_text="0 = lunes … 6 = domingo")
    hora_inicio = models.TimeField(null=True, blank=True, help_text="Vacía = todo el día")
    hora_fin = models.TimeField(null=True, blank=True)
    termina = models.DateField(null=True, blank=True, help_text="Último día. Vacío = hasta apagarla")
    activo = models.BooleanField(default=True)

    class Meta:
        ordering = ["-creado", "-id"]

    def __str__(self) -> str:
        return f"Oferta de {self.item}"

    def precio_para(self, normal: Decimal) -> Decimal | None:
        """Precio de oferta sobre este precio normal; None si no lo baja."""
        if self.tipo == self.Tipo.PORCENTAJE:
            precio = (normal * (100 - self.valor) / 100).quantize(Decimal("0.01"), ROUND_HALF_UP)
        else:
            precio = self.valor
        return precio if precio < normal else None

    def fin_vigente(self, ahora: datetime.datetime) -> datetime.datetime | None:
        """Cuándo termina el turno en curso, o None si ahora no aplica.

        ``ahora`` debe venir en el horario del negocio.
        """
        if not self.activo:
            return None
        hoy, inicio, fin = ahora.date(), self.hora_inicio, self.hora_fin
        cruza = inicio is None or fin is None or fin <= inicio
        # El turno de ayer solo sigue vivo si pasa de medianoche.
        for dia in (hoy, hoy - datetime.timedelta(days=1)) if cruza else (hoy,):
            if dia.weekday() not in self.dias or (self.termina and dia > self.termina):
                continue
            desde = datetime.datetime.combine(dia, inicio or datetime.time.min, ahora.tzinfo)
            hasta = datetime.datetime.combine(
                dia + datetime.timedelta(days=cruza), fin or datetime.time.min, ahora.tzinfo
            )
            if desde <= ahora < hasta:
                return hasta
        return None
