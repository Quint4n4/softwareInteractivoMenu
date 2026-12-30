"""Serializers de cuentas: entrada y salida separados, sin lógica de negocio."""
import re
from typing import Any

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import serializers

from .models import Modulo, PagoPlan, Plan, Tema, Tenant, ZonaHoraria
from .selectors import tenant_cobro_total

User = get_user_model()


class RegisterInput(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, min_length=8)
    nombre_negocio = serializers.CharField(max_length=120)
    slug = serializers.SlugField(required=False)

    def validate_username(self, value: str) -> str:
        if User.objects.filter(username=value).exists():
            raise serializers.ValidationError("Ese usuario ya existe.")
        return value

    def validate_slug(self, value: str) -> str:
        if value and Tenant.objects.filter(slug=value).exists():
            raise serializers.ValidationError("Ese subdominio ya está en uso.")
        return value


class UserOutput(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ("id", "username", "email", "first_name", "last_name")


class TenantOutput(serializers.ModelSerializer):
    class Meta:
        model = Tenant
        fields = (
            "id", "nombre", "slug", "dominio_propio", "tipo_negocio",
            "modo_vitrina", "idioma_default", "idiomas", "num_mesas", "activo",
            "whatsapp", "opciones_entrega", "zona_horaria",
        )


# --------------------------- Branding ---------------------------
class TenantUpdateInput(serializers.Serializer):
    # Ajustes del negocio. NO incluye slug/activo (identidad/estado).
    nombre = serializers.CharField(max_length=120, required=False)
    tipo_negocio = serializers.ChoiceField(choices=Tenant.TipoNegocio.choices, required=False)
    modo_vitrina = serializers.ChoiceField(choices=Tenant.ModoVitrina.choices, required=False)
    idioma_default = serializers.CharField(max_length=5, required=False)
    idiomas = serializers.ListField(child=serializers.CharField(max_length=5), required=False)
    num_mesas = serializers.IntegerField(min_value=0, max_value=200, required=False)
    whatsapp = serializers.CharField(max_length=25, required=False, allow_blank=True)
    opciones_entrega = serializers.ListField(
        child=serializers.ChoiceField(choices=["domicilio", "punto", "recoger"]),
        required=False, allow_empty=False,
    )
    zona_horaria = serializers.ChoiceField(choices=ZonaHoraria.choices, required=False)

    def validate_whatsapp(self, value: str) -> str:
        """Guarda solo dígitos. A un número de 10 dígitos le antepone 52 (México)."""
        digitos = re.sub(r"\D", "", value)
        if not digitos:
            if value.strip():
                raise serializers.ValidationError("Escribe un número de WhatsApp válido.")
            return ""
        if len(digitos) == 10:
            digitos = "52" + digitos
        if not 11 <= len(digitos) <= 15:
            raise serializers.ValidationError(
                "Escribe el número a 10 dígitos, o completo con la lada de tu país."
            )
        return digitos


class TemaInput(serializers.Serializer):
    color_primario = serializers.CharField(max_length=7, required=False)
    color_secundario = serializers.CharField(max_length=7, required=False)
    tipografia = serializers.CharField(max_length=60, required=False)


class TemaLogoInput(serializers.Serializer):
    logo = serializers.ImageField()


class TemaOutput(serializers.ModelSerializer):
    class Meta:
        model = Tema
        fields = ("color_primario", "color_secundario", "tipografia", "logo", "portada")


# --------------------- Plataforma (super-admin) ---------------------
class PlanOutput(serializers.ModelSerializer):
    modulos = serializers.SerializerMethodField()

    class Meta:
        model = Plan
        fields = ("id", "nombre", "precio_base", "descripcion", "ciclo", "modulos", "tarjetas", "precio_paquete")

    def get_modulos(self, obj: Plan) -> list[str]:
        return list(obj.modulos.values_list("clave", flat=True))


class PlanInput(serializers.Serializer):
    nombre = serializers.CharField(max_length=60)
    precio_base = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=0)
    descripcion = serializers.CharField(required=False, allow_blank=True, default="")
    ciclo = serializers.ChoiceField(choices=Plan.Ciclo.choices, required=False, default="anual")
    modulos = serializers.ListField(
        child=serializers.ChoiceField(choices=Modulo.Clave.choices), required=False, default=list
    )

    tarjetas = serializers.IntegerField(min_value=0, max_value=1000, required=False, default=0)
    precio_paquete = serializers.DecimalField(
        max_digits=10, decimal_places=2, min_value=0, required=False, allow_null=True, default=None
    )

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if {"tarjetas", "precio_paquete"} & set(attrs) and bool(attrs.get("tarjetas")) != (attrs.get("precio_paquete") is not None):
            raise serializers.ValidationError("El paquete necesita cuántas tarjetas trae y su precio. Para quitarlo, deja los dos vacíos.")
        return attrs

    def validate_modulos(self, value: list[str]) -> list[str]:
        if not {Modulo.Clave.MENU, Modulo.Clave.CATALOGO} & set(value):
            raise serializers.ValidationError("Un plan necesita al menos el Menú o el Catálogo.")
        if Modulo.Clave.PEDIDOS in value and Modulo.Clave.MENU not in value:
            raise serializers.ValidationError("Los pedidos en restaurante necesitan el Menú.")
        return value


class AdminTenantOutput(serializers.ModelSerializer):
    """Vista de un negocio para el panel de plataforma (incluye plan y dueño)."""
    plan_nombre = serializers.CharField(source="plan.nombre", read_only=True, default=None)
    owner_email = serializers.SerializerMethodField()
    estado_pago = serializers.SerializerMethodField()
    modulos_activos = serializers.SerializerMethodField()
    cobro_total = serializers.SerializerMethodField()
    se_pausa_el = serializers.DateField(read_only=True)
    tiene_pagos = serializers.SerializerMethodField()

    class Meta:
        model = Tenant
        fields = (
            "id", "nombre", "slug", "tipo_negocio", "modo_vitrina", "idiomas",
            "activo", "plan", "plan_nombre", "owner_email", "proximo_cobro", "estado_pago",
            "modulos_activos", "cobro_total", "se_pausa_el", "en_prueba", "con_tarjetas", "tiene_pagos", "creado",
        )

    def get_modulos_activos(self, obj: Tenant) -> list[dict[str, Any]]:
        # Usa el prefetch modulos__modulo, sin N+1.
        return [
            {"clave": tm.modulo.clave, "nombre": tm.modulo.nombre, "extra": tm.extra}
            for tm in obj.modulos.all()
            if tm.activo
        ]

    def get_estado_pago(self, obj: Tenant) -> str:
        if not obj.proximo_cobro:
            return "sin_fecha"
        if obj.pausado:
            return "pausado"
        if obj.vencido:
            return "vencido"
        if obj.plan and obj.plan.ciclo == Plan.Ciclo.PRUEBA:
            return "prueba"
        if obj.proximo_cobro == timezone.localdate():
            return "por_cobrar"
        return "prueba" if obj.en_prueba else "al_corriente"

    def get_tiene_pagos(self, obj: Tenant) -> bool:
        return len(obj.pagos_plan.all()) > 0  # usa el prefetch

    def get_cobro_total(self, obj: Tenant) -> str:
        return str(tenant_cobro_total(tenant=obj))

    def get_owner_email(self, obj: Tenant) -> str | None:
        # Itera sobre miembros prefetcheados (sin N+1).
        for m in obj.miembros.all():
            if m.rol == "owner":
                return m.usuario.email
        return None


class AdminTenantUpdateInput(serializers.Serializer):
    # NO incluye 'activo' (se cambia por suspender/reactivar) ni 'slug' (identidad).
    nombre = serializers.CharField(max_length=120, required=False)
    tipo_negocio = serializers.ChoiceField(choices=Tenant.TipoNegocio.choices, required=False)
    modo_vitrina = serializers.ChoiceField(choices=Tenant.ModoVitrina.choices, required=False)
    plan_id = serializers.IntegerField(required=False, allow_null=True)
    con_tarjetas = serializers.BooleanField(required=False)
    proximo_cobro = serializers.DateField(required=False, allow_null=True)


class PruebaInput(serializers.Serializer):
    dias = serializers.IntegerField(min_value=1, max_value=90, required=False)


class PagoInput(serializers.Serializer):
    monto = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=0, required=False)
    metodo = serializers.ChoiceField(choices=PagoPlan.Metodo.choices, required=False)
    nota = serializers.CharField(max_length=200, required=False, allow_blank=True)


class PagoOutput(serializers.ModelSerializer):
    metodo_label = serializers.CharField(source="get_metodo_display", read_only=True)

    class Meta:
        model = PagoPlan
        fields = ("id", "fecha", "monto", "metodo", "metodo_label", "nota", "plan_nombre", "tarjetas", "cubre_hasta")


# ----------------------- Módulos -----------------------
class ModuloOutput(serializers.ModelSerializer):
    class Meta:
        model = Modulo
        fields = ("id", "clave", "nombre", "descripcion", "precio_addon")


class TenantModuloOverviewSerializer(serializers.Serializer):
    """Cada módulo y cómo está en el negocio (dict, no modelo)."""
    clave = serializers.CharField()
    nombre = serializers.CharField()
    descripcion = serializers.CharField()
    precio_addon = serializers.DecimalField(max_digits=10, decimal_places=2)
    incluido = serializers.BooleanField()
    activo = serializers.BooleanField()
    precio_aplicado = serializers.DecimalField(
        max_digits=10, decimal_places=2, allow_null=True
    )


class TenantModuloSetInput(serializers.Serializer):
    clave = serializers.ChoiceField(choices=Modulo.Clave.choices)
    activo = serializers.BooleanField()
    precio_aplicado = serializers.DecimalField(
        max_digits=10, decimal_places=2, min_value=0, required=False, allow_null=True
    )
