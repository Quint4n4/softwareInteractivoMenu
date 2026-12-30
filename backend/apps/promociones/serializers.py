"""Serializers de entrada y salida para el módulo de cupones.

Regla: los serializers SOLO validan/formatean. Cero lógica de negocio.
"""
from __future__ import annotations

from decimal import Decimal

from rest_framework import serializers

from .models import Cupon, Oferta, todos_los_dias
from .selectors import ahora_en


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
# Ofertas por producto
# ---------------------------------------------------------------------------

class OfertaInput(serializers.Serializer):
    """Entrada para crear o reemplazar una oferta (siempre completa)."""

    item_id = serializers.IntegerField()
    tipo = serializers.ChoiceField(choices=Oferta.Tipo.choices)
    valor = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0.01"))
    dias = serializers.ListField(
        child=serializers.IntegerField(min_value=0, max_value=6),
        allow_empty=False, required=False, default=todos_los_dias,
    )
    hora_inicio = serializers.TimeField(required=False, allow_null=True, default=None)
    hora_fin = serializers.TimeField(required=False, allow_null=True, default=None)
    termina = serializers.DateField(required=False, allow_null=True, default=None)

    def validate_dias(self, value: list[int]) -> list[int]:
        return sorted(set(value))

    def validate(self, attrs: dict) -> dict:
        if attrs["tipo"] == Oferta.Tipo.PORCENTAJE and attrs["valor"] > 99:
            raise serializers.ValidationError({"valor": "El descuento puede ser de 1 a 99 %."})
        if (attrs["hora_inicio"] is None) != (attrs["hora_fin"] is None):
            raise serializers.ValidationError({"hora_fin": "Pon las dos horas, o ninguna."})
        if attrs["hora_inicio"] is not None and attrs["hora_inicio"] == attrs["hora_fin"]:
            raise serializers.ValidationError({"hora_fin": "Las dos horas son iguales."})
        return attrs


class OfertaActivoInput(serializers.Serializer):
    activo = serializers.BooleanField()


class OfertaOutput(serializers.ModelSerializer):
    precio = serializers.SerializerMethodField()
    vigente = serializers.SerializerMethodField()
    terminada = serializers.SerializerMethodField()

    class Meta:
        model = Oferta
        fields = (
            "id", "item_id", "tipo", "valor", "dias", "hora_inicio", "hora_fin", "termina",
            "activo", "precio", "vigente", "terminada",
        )

    def get_precio(self, obj: Oferta) -> str | None:
        """None si el precio normal bajó y la oferta ya no lo mejora."""
        precio = obj.precio_para(obj.item.precio)
        return None if precio is None else str(precio)

    def get_vigente(self, obj: Oferta) -> bool:
        """True si el cliente la está viendo en este momento."""
        return obj.fin_vigente(ahora_en(obj.tenant)) is not None

    def get_terminada(self, obj: Oferta) -> bool:
        return bool(
            obj.termina and obj.termina < ahora_en(obj.tenant).date() and not self.get_vigente(obj)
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
