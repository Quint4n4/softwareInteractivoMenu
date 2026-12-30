"""Serializers del catálogo: entrada y salida SIEMPRE separados y delgados.

Los serializers NO contienen lógica de negocio ni create()/update(); solo validan
la entrada y dan forma a la salida. La lógica vive en services.py / selectors.py.
"""
import secrets
from typing import Any

from rest_framework import serializers

from .models import Categoria, Coleccion, Destacado, Ilustracion, Item, ItemFoto, Variante


# ============================ Colección ============================
class ColeccionInput(serializers.Serializer):
    tipo = serializers.ChoiceField(choices=Coleccion.Tipo.choices, default=Coleccion.Tipo.MENU)
    nombre = serializers.CharField(max_length=120)
    orden = serializers.IntegerField(min_value=0, default=0)


class ColeccionUpdateInput(serializers.Serializer):
    # OJO: 'activo' (flag de estado) NO se expone aquí; va por endpoint propio.
    tipo = serializers.ChoiceField(choices=Coleccion.Tipo.choices, required=False)
    nombre = serializers.CharField(max_length=120, required=False)
    orden = serializers.IntegerField(min_value=0, required=False)


class ColeccionOutput(serializers.ModelSerializer):
    class Meta:
        model = Coleccion
        fields = ("id", "tipo", "nombre", "activo", "orden")


# ============================ Categoría ============================
class CategoriaInput(serializers.Serializer):
    coleccion_id = serializers.IntegerField()
    nombre = serializers.CharField(max_length=120)
    orden = serializers.IntegerField(min_value=0, default=0)
    i18n = serializers.JSONField(required=False)


class CategoriaUpdateInput(serializers.Serializer):
    nombre = serializers.CharField(max_length=120, required=False)
    orden = serializers.IntegerField(min_value=0, required=False)
    i18n = serializers.JSONField(required=False)


class CategoriaImagenElegirInput(serializers.Serializer):
    """Imagen sin subir archivo: la foto de un producto o una ilustración."""
    item_id = serializers.IntegerField(required=False)
    ilustracion = serializers.ChoiceField(choices=Ilustracion.choices, required=False)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if len(attrs) != 1:
            raise serializers.ValidationError("Elige una foto o una ilustración.")
        return attrs


class CategoriaOutput(serializers.ModelSerializer):
    imagen = serializers.CharField(source="imagen_url", read_only=True)

    class Meta:
        model = Categoria
        fields = (
            "id", "coleccion_id", "nombre", "imagen", "imagen_item_id", "ilustracion",
            "orden", "activo", "i18n",
        )


# ======================= Grupos de opciones ========================
_ID_OPCION = r"^[a-z0-9]{1,12}$"


def _completar_ids(filas: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Pone id a las filas nuevas y rechaza los repetidos (el carrito los usa)."""
    for fila in filas:
        fila["id"] = fila.get("id") or secrets.token_hex(4)
    if len({f["id"] for f in filas}) != len(filas):
        raise serializers.ValidationError("Hay opciones repetidas.")
    return filas


class OpcionInput(serializers.Serializer):
    id = serializers.RegexField(_ID_OPCION, required=False, allow_blank=True)
    nombre = serializers.CharField(max_length=80)
    nombre_en = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    precio = serializers.DecimalField(max_digits=8, decimal_places=2, min_value=0, default=0)

    def validate_precio(self, value: Any) -> str:
        return f"{value:.2f}"  # el JSON guarda texto, sin errores de redondeo


class GrupoInput(serializers.Serializer):
    """Una pregunta. Si es obligatoria se eligen exactamente ``max``; si no, hasta ``max``."""
    id = serializers.RegexField(_ID_OPCION, required=False, allow_blank=True)
    nombre = serializers.CharField(max_length=80)
    nombre_en = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    obligatorio = serializers.BooleanField(default=False)
    max = serializers.IntegerField(min_value=1, max_value=30, default=1)
    opciones = OpcionInput(many=True, allow_empty=False, max_length=30)

    def validate_opciones(self, value: list[dict[str, Any]]) -> list[dict[str, Any]]:
        return _completar_ids(value)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if attrs["max"] > len(attrs["opciones"]):
            raise serializers.ValidationError(
                f"En '{attrs['nombre']}' se pueden elegir más opciones de las que hay."
            )
        return attrs


class _ConGrupos(serializers.Serializer):
    grupos = GrupoInput(many=True, required=False, max_length=10)

    def validate_grupos(self, value: list[dict[str, Any]]) -> list[dict[str, Any]]:
        # A tipos simples, para que el JSONField los pueda guardar.
        return _completar_ids(
            [{**g, "opciones": [dict(o) for o in g["opciones"]]} for g in value]
        )


# ============================== Item ===============================
class VarianteOutput(serializers.ModelSerializer):
    class Meta:
        model = Variante
        fields = ("id", "item_id", "nombre", "precio_extra", "stock")


class ItemFotoOutput(serializers.ModelSerializer):
    class Meta:
        model = ItemFoto
        fields = ("id", "imagen", "orden")


class ItemInput(_ConGrupos):
    categoria_id = serializers.IntegerField()
    nombre = serializers.CharField(max_length=160)
    precio = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=0)
    descripcion = serializers.CharField(required=False, allow_blank=True, default="")
    moneda = serializers.CharField(max_length=3, default="MXN")
    etiqueta = serializers.CharField(max_length=40, required=False, allow_blank=True, default="")
    es_paquete = serializers.BooleanField(default=False)
    incluye = serializers.ListField(child=serializers.CharField(), required=False, default=list)
    sku = serializers.CharField(max_length=60, required=False, allow_blank=True, default="")
    stock = serializers.IntegerField(required=False, allow_null=True, min_value=0)
    orden = serializers.IntegerField(min_value=0, default=0)
    i18n = serializers.JSONField(required=False)
    tiempo_preparacion = serializers.IntegerField(required=False, allow_null=True, min_value=0)
    limite_diario = serializers.IntegerField(required=False, allow_null=True, min_value=0)


class ItemUpdateInput(_ConGrupos):
    # 'disponible' y 'destacado' (flags de estado) NO se exponen aquí.
    nombre = serializers.CharField(max_length=160, required=False)
    precio = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=0, required=False)
    descripcion = serializers.CharField(required=False, allow_blank=True)
    moneda = serializers.CharField(max_length=3, required=False)
    etiqueta = serializers.CharField(max_length=40, required=False, allow_blank=True)
    es_paquete = serializers.BooleanField(required=False)
    incluye = serializers.ListField(child=serializers.CharField(), required=False)
    sku = serializers.CharField(max_length=60, required=False, allow_blank=True)
    stock = serializers.IntegerField(required=False, allow_null=True, min_value=0)
    orden = serializers.IntegerField(min_value=0, required=False)
    i18n = serializers.JSONField(required=False)
    tiempo_preparacion = serializers.IntegerField(required=False, allow_null=True, min_value=0)
    limite_diario = serializers.IntegerField(required=False, allow_null=True, min_value=0)


class ItemDisponibilidadInput(serializers.Serializer):
    disponible = serializers.BooleanField()


class ImagenInput(serializers.Serializer):
    imagen = serializers.ImageField()


class ItemOutput(serializers.ModelSerializer):
    variantes = VarianteOutput(many=True, read_only=True)
    fotos = ItemFotoOutput(many=True, read_only=True)
    sin_existencias = serializers.BooleanField(read_only=True)

    class Meta:
        model = Item
        fields = (
            "id", "categoria_id", "nombre", "descripcion", "precio", "moneda",
            "imagen", "disponible", "destacado", "etiqueta", "es_paquete",
            "incluye", "orden", "sku", "stock", "i18n",
            "tiempo_preparacion", "limite_diario",
            "variantes", "grupos", "fotos", "sin_existencias",
        )


# ============================ Portada ==============================
class DestacadoInput(serializers.Serializer):
    item_id = serializers.IntegerField()
    titulo = serializers.ChoiceField(choices=Destacado.Titulo.choices)


class DestacadosInput(serializers.Serializer):
    destacados = DestacadoInput(many=True, max_length=6)

    def validate_destacados(self, value: list[dict[str, Any]]) -> list[dict[str, Any]]:
        if len({d["item_id"] for d in value}) != len(value):
            raise serializers.ValidationError("Ese producto ya está en la portada.")
        return value


class DestacadoOutput(serializers.ModelSerializer):
    class Meta:
        model = Destacado
        fields = ("item_id", "titulo")


# ============================ Variante =============================
class VarianteInput(serializers.Serializer):
    item_id = serializers.IntegerField()
    nombre = serializers.CharField(max_length=80)
    precio_extra = serializers.DecimalField(max_digits=10, decimal_places=2, default=0)
    stock = serializers.IntegerField(required=False, allow_null=True, min_value=0)


class VarianteUpdateInput(serializers.Serializer):
    nombre = serializers.CharField(max_length=80, required=False)
    precio_extra = serializers.DecimalField(max_digits=10, decimal_places=2, required=False)
    stock = serializers.IntegerField(required=False, allow_null=True, min_value=0)


# ===================== Vitrina pública (output) ====================
class PublicItemOutput(serializers.ModelSerializer):
    """Serializer público de un item del menú/catálogo.

    Incluye:
    - ``tiempo_preparacion``: minutos de preparación (null si no está configurado).
    - ``agotado_hoy``: True si el dueño lo marcó agotado o si ya alcanzó su límite diario de ventas.
      El valor es inyectado desde el context['agotados_hoy'] (dict de item_id → bool)
      calculado con UNA query agregada por el selector; si no viene en el contexto
      el campo devuelve False (degradación sin error).
    - ``oferta``: la que aplica en este momento, de context['ofertas'], o null.
      ``precio`` sigue siendo el normal.
    """

    variantes = VarianteOutput(many=True, read_only=True)
    fotos = ItemFotoOutput(many=True, read_only=True)
    sin_existencias = serializers.BooleanField(read_only=True)
    agotado_hoy = serializers.SerializerMethodField()
    oferta = serializers.SerializerMethodField()

    class Meta:
        model = Item
        fields = (
            "id", "nombre", "descripcion", "precio", "moneda", "imagen",
            "destacado", "etiqueta", "es_paquete", "incluye", "sku",
            "i18n", "tiempo_preparacion", "agotado_hoy", "variantes", "grupos",
            "fotos", "stock", "sin_existencias", "oferta",
        )

    def get_oferta(self, obj: Item) -> dict[str, Any] | None:
        vigente = self.context.get("ofertas", {}).get(obj.pk)
        return vigente and {
            "precio": str(vigente.precio), "hasta": vigente.hasta, "segundos": vigente.segundos,
        }

    def get_agotado_hoy(self, obj: Item) -> bool:
        agotados: dict[int, bool] = self.context.get("agotados_hoy", {})
        return not obj.disponible or agotados.get(obj.pk, False)


class PublicCategoriaOutput(serializers.ModelSerializer):
    imagen = serializers.CharField(source="imagen_url", read_only=True)
    items = serializers.SerializerMethodField()

    class Meta:
        model = Categoria
        fields = ("id", "nombre", "imagen", "ilustracion", "orden", "i18n", "items")

    def get_items(self, obj: Categoria) -> Any:
        qs = sorted(obj.items.all(), key=lambda i: i.orden)  # los agotados también se ven
        return PublicItemOutput(qs, many=True, context=self.context).data


class PublicColeccionOutput(serializers.ModelSerializer):
    categorias = serializers.SerializerMethodField()

    class Meta:
        model = Coleccion
        fields = ("id", "tipo", "nombre", "orden", "categorias")

    def get_categorias(self, obj: Coleccion) -> Any:
        qs = [c for c in obj.categorias.all() if c.activo]
        qs.sort(key=lambda c: c.orden)
        return PublicCategoriaOutput(qs, many=True, context=self.context).data
