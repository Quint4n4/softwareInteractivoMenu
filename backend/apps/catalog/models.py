"""Motor de contenido: MENÚ y CATÁLOGO comparten la misma estructura."""
import uuid

from django.db import models

from apps.core.models import TenantModel


class Coleccion(TenantModel):
    """Un menú o un catálogo. El 'tipo' decide cómo se presenta."""

    class Tipo(models.TextChoices):
        MENU = "menu", "Menú"
        CATALOGO = "catalogo", "Catálogo"

    tipo = models.CharField(max_length=10, choices=Tipo.choices, default=Tipo.MENU)
    nombre = models.CharField(max_length=120)
    activo = models.BooleanField(default=True)
    orden = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["orden"]

    def __str__(self):
        return f"{self.nombre} ({self.tipo})"


class Ilustracion(models.TextChoices):
    """Dibujos incluidos para las categorías (frontend/public/ilustra/<clave>.svg)."""
    PAQUETES = "paquetes", "Paquetes"
    DESAYUNOS = "desayunos", "Desayunos"
    COMIDAS = "comidas", "Comidas"
    HAMBURGUESA = "hamburguesa", "Hamburguesas"
    PIZZA = "pizza", "Pizza"
    TACOS = "tacos", "Tacos"
    PAPAS = "papas", "Papas"
    SUSHI = "sushi", "Sushi"
    SOPA = "sopa", "Sopas"
    CAFE = "cafe", "Café"
    BEBIDAS = "bebidas", "Bebidas"
    POSTRES = "postres", "Postres"
    HELADO = "helado", "Helados"
    DONA = "dona", "Donas"
    LABIAL = "labial", "Belleza"
    BOLSA = "bolsa", "Tienda"


class Categoria(TenantModel):
    """La imagen que ve el cliente es la primera que haya: la que subió el dueño, la
    foto del producto que eligió, su ilustración o una según el nombre."""
    coleccion = models.ForeignKey(
        Coleccion, on_delete=models.CASCADE, related_name="categorias"
    )
    nombre = models.CharField(max_length=120)
    imagen = models.ImageField(
        upload_to="categorias/", blank=True, null=True,
        help_text="Vacía = la vitrina usa una ilustración según el nombre",
    )
    imagen_item = models.ForeignKey(
        "Item", on_delete=models.SET_NULL, null=True, blank=True, related_name="+",
        help_text="Producto cuya foto se usa como imagen de la categoría",
    )
    ilustracion = models.CharField(
        max_length=20, choices=Ilustracion.choices, blank=True, default="", db_default=""
    )
    orden = models.PositiveIntegerField(default=0)
    activo = models.BooleanField(default=True)
    i18n = models.JSONField(
        default=dict, blank=True, help_text='{"en": {"nombre": "..."}}'
    )

    class Meta:
        ordering = ["orden"]

    def __str__(self):
        return self.nombre

    @property
    def imagen_url(self) -> str | None:
        """Foto propia o la del producto elegido (se pinta redonda, no como dibujo)."""
        if self.imagen:
            return self.imagen.url
        if self.imagen_item and self.imagen_item.imagen:
            return self.imagen_item.imagen.url
        return None


class Item(TenantModel):
    """Platillo (menú) o producto (catálogo)."""
    categoria = models.ForeignKey(
        Categoria, on_delete=models.CASCADE, related_name="items"
    )
    nombre = models.CharField(max_length=160)
    descripcion = models.TextField(blank=True)
    precio = models.DecimalField(max_digits=10, decimal_places=2)
    moneda = models.CharField(max_length=3, default="MXN")
    imagen = models.ImageField(upload_to="items/", blank=True, null=True)
    disponible = models.BooleanField(default=True)
    destacado = models.BooleanField(default=False)
    etiqueta = models.CharField(
        max_length=40, blank=True, help_text="Ej. 'Favorito', 'Ligero', 'Nuevo'"
    )
    orden = models.PositiveIntegerField(default=0)
    # Paquete / combo: una lista de lo que incluye (ej. "Desayuno Canela").
    es_paquete = models.BooleanField(default=False)
    incluye = models.JSONField(
        default=list, blank=True, help_text='["Café", "Pan dulce", ...]'
    )
    # Configurables por el dueño: tiempo de preparación y límite diario de ventas.
    tiempo_preparacion = models.PositiveIntegerField(
        null=True, blank=True,
        help_text="Minutos para preparar este platillo",
    )
    limite_diario = models.PositiveIntegerField(
        null=True, blank=True,
        help_text="Máximo que se puede vender por día; null = sin límite",
    )
    # Campos propios del catálogo (opcionales para menú)
    sku = models.CharField(max_length=60, blank=True)
    stock = models.IntegerField(
        null=True, blank=True, help_text="Null = no se controla inventario"
    )
    i18n = models.JSONField(default=dict, blank=True)
    # Preguntas que el cliente responde al pedirlo (término, extras…). Se guardan
    # juntas porque siempre se leen y se editan con el producto.
    grupos = models.JSONField(
        default=list, blank=True,
        db_default=models.Value([], output_field=models.JSONField()),
        help_text='[{"id", "nombre", "nombre_en", "obligatorio", "max", '
                  '"opciones": [{"id", "nombre", "nombre_en", "precio"}]}]',
    )

    class Meta:
        ordering = ["orden"]

    def __str__(self):
        return self.nombre

    @property
    def sin_existencias(self) -> bool:
        """True si ya no queda nada que vender. Con opciones, si todas se acabaron."""
        variantes = list(self.variantes.all())
        if variantes:
            return all(v.existencias(self) == 0 for v in variantes)
        return self.stock is not None and self.stock <= 0


class Destacado(TenantModel):
    """Producto que recibe al cliente en la portada, en una tarjeta grande."""

    class Titulo(models.TextChoices):
        MES = "mes", "Producto del mes"
        NUEVO = "nuevo", "Nuevo"
        RECOMENDADO = "recomendado", "Recomendado"

    item = models.OneToOneField(Item, on_delete=models.CASCADE, related_name="en_portada")
    titulo = models.CharField(max_length=12, choices=Titulo.choices, default=Titulo.MES)
    orden = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["orden", "id"]

    def __str__(self):
        return f"{self.get_titulo_display()}: {self.item}"


class ItemFoto(TenantModel):
    """Fotos adicionales de un producto. La portada sigue siendo ``Item.imagen``."""
    item = models.ForeignKey(Item, on_delete=models.CASCADE, related_name="fotos")
    imagen = models.ImageField(upload_to="items/")
    orden = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["orden", "id"]

    def __str__(self):
        return f"Foto {self.pk} de {self.item_id}"


class Variante(TenantModel):
    """Tamaños / opciones con precio extra (ej. chico/grande)."""
    item = models.ForeignKey(Item, on_delete=models.CASCADE, related_name="variantes")
    nombre = models.CharField(max_length=80)
    precio_extra = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    stock = models.IntegerField(
        null=True, blank=True,
        help_text="Existencias de esta opción. Null = usa las del producto",
    )

    class Meta:
        ordering = ["id"]

    def existencias(self, item: "Item") -> int | None:
        """Unidades disponibles de esta opción (None = no se controla)."""
        valor = self.stock if self.stock is not None else item.stock
        return None if valor is None else max(valor, 0)

    def __str__(self):
        return self.nombre


class CodigoQR(TenantModel):
    class Tipo(models.TextChoices):
        VITRINA = "vitrina", "Vitrina general"
        MESA = "mesa", "Mesa"

    tipo = models.CharField(max_length=10, choices=Tipo.choices, default=Tipo.VITRINA)
    token = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    etiqueta = models.CharField(max_length=60, blank=True, help_text="Ej. 'Mesa 4'")

    def __str__(self):
        return self.etiqueta or str(self.token)
