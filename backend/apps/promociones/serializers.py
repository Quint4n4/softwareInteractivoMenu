"""Serializers de entrada y salida para el módulo de cupones.

Regla: los serializers SOLO validan/formatean. Cero lógica de negocio.
"""
from __future__ import annotations

from decimal import Decimal

from rest_framework import serializers

from .models import Cupon


# ---------------------------------------------------------------------------
# CRUD del dueño
# ---------------------------------------------------------------------------

class CuponInput(serializers.Serializer):
    """Entrada para crear un cupón."""

    codigo = serializers.CharField(max_length=30)
    tipo = serializers.ChoiceField(choices=Cupon.Tipo.choices)
    valor = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0"))
    min_compra = serializers.DecimalField(
        max_digits=10, decimal_places=2, min_value=Decimal("0"), required=False, default=Decimal("0")
    )
    expira = serializers.DateField(required=False, allow_null=True, default=None)
    usos_max = serializers.IntegerField(required=False, allow_null=True, default=None, min_value=1)

    def validate(self, attrs: dict) -> dict:
        tipo = attrs.get("tipo")
        valor = attrs.get("valor")
        if tipo == Cupon.Tipo.PORCENTAJE and valor is not None and valor > 100:
            raise serializers.ValidationError(
                {"valor": "Para tipo 'porcentaje', el valor no puede superar 100."}
            )
        return attrs


class CuponUpdateInput(serializers.Serializer):
    """Entrada para actualizar campos permitidos de un cupón (PATCH parcial)."""

    codigo = serializers.CharField(max_length=30, required=False)
    tipo = serializers.ChoiceField(choices=Cupon.Tipo.choices, required=False)
    valor = serializers.DecimalField(
        max_digits=10, decimal_places=2, min_value=Decimal("0"), required=False
    )
    min_compra = serializers.DecimalField(
        max_digits=10, decimal_places=2, min_value=Decimal("0"), required=False
    )
    expira = serializers.DateField(required=False, allow_null=True)
    usos_max = serializers.IntegerField(required=False, allow_null=True, min_value=1)

    def validate(self, attrs: dict) -> dict:
        tipo = attrs.get("tipo")
        valor = attrs.get("valor")
        if tipo == Cupon.Tipo.PORCENTAJE and valor is not None and valor > 100:
            raise serializers.ValidationError(
                {"valor": "Para tipo 'porcentaje', el valor no puede superar 100."}
            )
        return attrs


class CuponOutput(serializers.ModelSerializer):
    """Salida completa de un cupón para el panel del dueño."""

    tipo_label = serializers.CharField(source="get_tipo_display", read_only=True)

    class Meta:
        model = Cupon
        fields = (
            "id",
            "codigo",
            "tipo",
            "tipo_label",
            "valor",
            "activo",
            "min_compra",
            "expira",
            "usos_max",
            "usos",
            "creado",
            "actualizado",
        )


# ---------------------------------------------------------------------------
# Validación pública
# ---------------------------------------------------------------------------

class CuponValidarInput(serializers.Serializer):
    """Entrada del endpoint público de validación de cupón."""

    codigo = serializers.CharField(max_length=30)
    subtotal = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0"))


class CuponValidarOutput(serializers.Serializer):
    """Respuesta del endpoint público de validación."""

    valido = serializers.BooleanField()
    descuento = serializers.CharField()
    codigo = serializers.CharField()
    mensaje = serializers.CharField()
