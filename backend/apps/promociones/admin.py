from django.contrib import admin

from .models import Cupon, Oferta


@admin.register(Cupon)
class CuponAdmin(admin.ModelAdmin):
    list_display = (
        "codigo",
        "tipo",
        "valor",
        "activo",
        "min_compra",
        "expira",
        "usos_max",
        "usos",
        "tenant",
        "creado",
    )
    list_filter = ("tipo", "activo", "tenant")
    search_fields = ("codigo",)
    readonly_fields = ("usos", "creado", "actualizado")


@admin.register(Oferta)
class OfertaAdmin(admin.ModelAdmin):
    list_display = ("item", "tipo", "valor", "activo", "termina", "tenant")
    list_filter = ("activo", "tenant")
