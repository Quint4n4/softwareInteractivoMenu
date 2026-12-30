from django.contrib import admin

from .models import Cupon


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
