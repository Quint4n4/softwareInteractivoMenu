"""Cuentas, negocios (tenants), planes, módulos y pagos."""
import uuid
from datetime import date, timedelta

from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.core.models import TenantModel, TimeStamped


def opciones_entrega_default() -> list[str]:
    return ["domicilio", "punto", "recoger"]


class ZonaHoraria(models.TextChoices):
    """Horarios de México. Deciden a qué hora empieza y termina una oferta."""
    CENTRO = "America/Mexico_City", "Centro de México"
    CANCUN = "America/Cancun", "Quintana Roo"
    MAZATLAN = "America/Mazatlan", "Sinaloa, Nayarit y Baja California Sur"
    HERMOSILLO = "America/Hermosillo", "Sonora"
    JUAREZ = "America/Ciudad_Juarez", "Ciudad Juárez"
    TIJUANA = "America/Tijuana", "Baja California"


# Días que la página de un negocio sigue en línea después de vencer su cobro.
DIAS_GRACIA = 7


class Tenant(TimeStamped):
    """Cada negocio (restaurante, tienda, etc.) es un tenant."""

    class TipoNegocio(models.TextChoices):
        RESTAURANTE = "restaurante", "Restaurante"
        TIENDA = "tienda", "Tienda / Comercio"
        OTRO = "otro", "Otro"

    class ModoVitrina(models.TextChoices):
        MENU = "menu", "Solo Menú"
        CATALOGO = "catalogo", "Solo Catálogo"
        AMBOS = "ambos", "Menú y Catálogo"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    nombre = models.CharField(max_length=120)
    slug = models.SlugField(unique=True, help_text="Subdominio: <slug>.tudominio.com")
    dominio_propio = models.CharField(
        max_length=255, blank=True, null=True, unique=True
    )
    tipo_negocio = models.CharField(
        max_length=20, choices=TipoNegocio.choices, default=TipoNegocio.RESTAURANTE
    )
    modo_vitrina = models.CharField(
        max_length=10, choices=ModoVitrina.choices, default=ModoVitrina.MENU
    )
    idioma_default = models.CharField(max_length=5, default="es")
    idiomas = models.JSONField(default=list, blank=True, help_text='["es", "en"]')
    num_mesas = models.PositiveIntegerField(default=0, help_text="Número de mesas del restaurante (para generar un QR por mesa)")
    proximo_cobro = models.DateField(null=True, blank=True, help_text="Fecha del próximo cobro de la suscripción")
    whatsapp = models.CharField(
        max_length=15, blank=True, default="",
        help_text="Número del negocio con lada de país, solo dígitos. Recibe los pedidos del catálogo.",
    )
    opciones_entrega = models.JSONField(
        default=opciones_entrega_default, blank=True,
        help_text='Formas de entrega de la tienda: "domicilio", "punto" y/o "recoger".',
    )
    zona_horaria = models.CharField(
        max_length=40, choices=ZonaHoraria.choices,
        default=ZonaHoraria.CENTRO, db_default=ZonaHoraria.CENTRO.value,
        help_text="Horario con el que empiezan y terminan sus ofertas.",
    )
    activo = models.BooleanField(default=True)
    plan = models.ForeignKey(
        "Plan", on_delete=models.SET_NULL, null=True, blank=True, related_name="tenants"
    )
    en_prueba = models.BooleanField(default=False, help_text="Prueba gratis de su plan; termina al registrar el primer pago.")
    con_tarjetas = models.BooleanField(default=False, help_text="El próximo cobro es el paquete del plan con tarjetas NFC.")

    def __str__(self):
        return self.nombre

    @property
    def vencido(self) -> bool:
        return bool(self.proximo_cobro and self.proximo_cobro < timezone.localdate())

    @property
    def se_pausa_el(self) -> date | None:
        """Primer día sin página si no se registra el pago."""
        return self.proximo_cobro + timedelta(days=DIAS_GRACIA + 1) if self.proximo_cobro else None

    @property
    def pausado(self) -> bool:
        """Sin pagar y con los días de gracia agotados. Se calcula al consultarlo:
        no depende de ninguna tarea programada y se quita solo al registrar el pago."""
        return bool(self.se_pausa_el and self.se_pausa_el <= timezone.localdate())

    @property
    def en_linea(self) -> bool:
        """¿Los clientes pueden ver la página y pedir?"""
        return self.activo and not self.pausado


class Tema(models.Model):
    """Branding del tenant: el 'frontend distinto' por configuración."""
    tenant = models.OneToOneField(Tenant, on_delete=models.CASCADE, related_name="tema")
    logo = models.ImageField(upload_to="logos/", blank=True, null=True)
    portada = models.ImageField(upload_to="portadas/", blank=True, null=True)
    color_primario = models.CharField(max_length=7, default="#1F3864")
    color_secundario = models.CharField(max_length=7, default="#2E75B6")
    tipografia = models.CharField(max_length=60, default="Inter")

    def __str__(self):
        return f"Tema de {self.tenant}"


class Membership(TimeStamped):
    """Relaciona usuarios (Django auth) con un tenant y su rol."""

    class Rol(models.TextChoices):
        OWNER = "owner", "Dueño"
        STAFF = "staff", "Personal"

    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name="miembros")
    usuario = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="membresias"
    )
    rol = models.CharField(max_length=10, choices=Rol.choices, default=Rol.OWNER)

    class Meta:
        unique_together = ("tenant", "usuario")

    def __str__(self):
        return f"{self.usuario} @ {self.tenant} ({self.rol})"


class Plan(TimeStamped):
    class Ciclo(models.TextChoices):
        PRUEBA = "prueba", "Prueba (3 meses)"
        ANUAL = "anual", "Anual"

    nombre = models.CharField(max_length=60)
    precio_base = models.DecimalField(max_digits=10, decimal_places=2)
    descripcion = models.TextField(blank=True)
    ciclo = models.CharField(max_length=10, choices=Ciclo.choices, default=Ciclo.ANUAL)
    modulos = models.ManyToManyField("Modulo", blank=True, related_name="planes")
    # Paquete opcional: el primer año del plan y las tarjetas NFC a un solo precio.
    tarjetas = models.PositiveSmallIntegerField(default=0, help_text="Tarjetas NFC que incluye el paquete.")
    precio_paquete = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)

    def __str__(self):
        return self.nombre


class Modulo(TimeStamped):
    """Lo que un plan puede incluir. Cada módulo enciende algo real del sistema.

    Existencias, agotados, idiomas, QR y ticket no son módulos: vienen incluidos.
    """

    class Clave(models.TextChoices):
        MENU = "menu", "Menú digital"
        PEDIDOS = "pedidos", "Pedidos en restaurante"
        CATALOGO = "catalogo", "Catálogo con WhatsApp"
        PROMOCIONES = "promociones", "Cupones y ofertas"

    clave = models.CharField(max_length=20, choices=Clave.choices, unique=True)
    nombre = models.CharField(max_length=60)
    descripcion = models.TextField(blank=True)
    precio_addon = models.DecimalField(max_digits=10, decimal_places=2, default=0)

    def __str__(self):
        return self.nombre


class TenantModulo(TimeStamped):
    """Qué módulos tiene activos cada negocio, y cuáles contrató aparte de su plan."""
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name="modulos")
    modulo = models.ForeignKey(Modulo, on_delete=models.CASCADE)
    activo = models.BooleanField(default=True)
    extra = models.BooleanField(default=False, help_text="Contratado aparte: se conserva al cambiar o editar el plan.")
    precio_aplicado = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    activado_en = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("tenant", "modulo")

    def __str__(self):
        return f"{self.tenant} · {self.modulo}"


class PagoPlan(TimeStamped):
    """Un cobro recibido de un negocio. Guarda lo que decía el plan ese día."""

    class Metodo(models.TextChoices):
        EFECTIVO = "efectivo", "Efectivo"
        TRANSFERENCIA = "transferencia", "Transferencia"
        TARJETA = "tarjeta", "Tarjeta"
        OTRO = "otro", "Otro"

    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name="pagos_plan")
    fecha = models.DateField(default=timezone.localdate)
    monto = models.DecimalField(max_digits=10, decimal_places=2)
    metodo = models.CharField(max_length=15, choices=Metodo.choices, default=Metodo.TRANSFERENCIA)
    nota = models.CharField(max_length=200, blank=True, default="")
    plan_nombre = models.CharField(max_length=60, blank=True, default="")
    tarjetas = models.PositiveSmallIntegerField(default=0, help_text="Tarjetas NFC que incluyó este pago.")
    cubre_hasta = models.DateField(help_text="Próximo cobro que quedó al registrar este pago.")
    registrado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )

    class Meta:
        ordering = ["-fecha", "-id"]

    def __str__(self):
        return f"{self.tenant} · {self.monto} · {self.fecha}"


class Suscripcion(TenantModel):
    class Estado(models.TextChoices):
        PRUEBA = "prueba", "Periodo de prueba"
        ACTIVA = "activa", "Activa"
        SUSPENDIDA = "suspendida", "Suspendida"
        CANCELADA = "cancelada", "Cancelada"

    plan = models.ForeignKey(Plan, on_delete=models.PROTECT)
    estado = models.CharField(max_length=12, choices=Estado.choices, default=Estado.PRUEBA)
    inicia = models.DateField()
    proximo_cobro = models.DateField(null=True, blank=True)

    def __str__(self):
        return f"Suscripción {self.tenant} ({self.estado})"
