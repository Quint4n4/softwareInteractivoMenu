"""Pasa los datos a los planes y módulos que existen de verdad.

- "Order & Pay" se convierte en "Pedidos en restaurante" (lo que ya hacía).
- Se borran los módulos que nunca tuvieron función.
- Básico y Pro pasan a ser Menú digital y Restaurante completo; Premium se une a este último.
- Ningún negocio pierde lo que ya usaba: lo que su plan nuevo no trae queda como extra sin costo.

En una base nueva no hace nada: los datos los crean seed_modulos y seed_planes.
"""
from django.db import migrations

MODULOS = {
    "menu": ("Menú digital", "El cliente ve la carta en su celular. El negocio cambia platillos, precios, fotos y agotados."),
    "pedidos": ("Pedidos en restaurante", "El cliente pide desde su mesa y la orden llega a la pantalla del negocio, con ventas y ticket por WhatsApp."),
    "catalogo": ("Catálogo con WhatsApp", "Tienda con carrito: el pedido llega por WhatsApp y queda en el panel, con existencias."),
    "promociones": ("Cupones", "Códigos de descuento para los clientes."),
}
SIN_FUNCION = ["reservas", "fidelidad", "resenas", "whatsapp", "reportes", "inventario", "sucursales"]
MENU = ("Menú digital", "Para restaurantes: el cliente ve el menú desde la tarjeta de su mesa. Solo para ver, sin pedidos.", ["menu"])
COMPLETO = ("Restaurante completo", "Menú y pedidos desde la mesa, que llegan a la pantalla del restaurante. Incluye ventas, ticket por WhatsApp y cupones.", ["menu", "pedidos", "promociones"])
CATALOGO = ("Catálogo", "Para vendedores: productos con carrito y pedido por WhatsApp, existencias y lista de pedidos.", ["catalogo"])


def adelante(apps, schema_editor):
    Modulo = apps.get_model("accounts", "Modulo")
    Plan = apps.get_model("accounts", "Plan")
    Tenant = apps.get_model("accounts", "Tenant")
    TenantModulo = apps.get_model("accounts", "TenantModulo")
    Suscripcion = apps.get_model("accounts", "Suscripcion")
    if not Modulo.objects.exists():
        return

    Modulo.objects.filter(clave="order_pay").update(clave="pedidos", precio_addon=2000)
    Modulo.objects.filter(clave__in=SIN_FUNCION).delete()
    for clave, (nombre, descripcion) in MODULOS.items():
        m, _ = Modulo.objects.get_or_create(clave=clave, defaults={"nombre": nombre})
        m.nombre, m.descripcion = nombre, descripcion
        m.save()

    def poner(plan, datos):
        nombre, descripcion, claves = datos
        plan.nombre, plan.descripcion = nombre, descripcion
        plan.save()
        plan.modulos.set(Modulo.objects.filter(clave__in=claves))
        return plan

    if Plan.objects.exists():
        basico = Plan.objects.filter(nombre="Básico").first()
        poner(basico or Plan(precio_base=1990, ciclo="anual"), MENU)
        pro = Plan.objects.filter(nombre="Pro").first()
        completo = poner(pro or Plan(precio_base=3990, ciclo="anual"), COMPLETO)
        poner(Plan(precio_base=1990, ciclo="anual"), CATALOGO)
        Tenant.objects.filter(plan__nombre="Premium").update(plan=completo)
        for viejo in Plan.objects.filter(nombre__in=["Premium", "Prueba"], tenants=None):
            if not Suscripcion.objects.filter(plan=viejo).exists():
                viejo.delete()

    modulos = list(Modulo.objects.all())
    Item = apps.get_model("catalog", "Item")
    for tenant in Tenant.objects.all():
        del_plan = set(tenant.plan.modulos.values_list("clave", flat=True)) if tenant.plan else set()
        # Sin plan pero con platillos: antes mostraba su menú y recibía pedidos sin módulo.
        usa_menu = not tenant.plan and Item._base_manager.filter(
            tenant=tenant, categoria__coleccion__tipo="menu").exists()
        for m in modulos:
            tm = TenantModulo.objects.filter(tenant=tenant, modulo=m).first()
            if m.clave in del_plan:
                tm = tm or TenantModulo(tenant=tenant, modulo=m)
                tm.activo, tm.extra = True, False
            elif (tm and tm.activo) or (usa_menu and m.clave in ("menu", "pedidos")):
                tm = tm or TenantModulo(tenant=tenant, modulo=m)
                tm.activo, tm.extra = True, True
            if tm:
                tm.precio_aplicado = 0
                tm.save()


class Migration(migrations.Migration):
    dependencies = [("accounts", "0008_planes_reales_y_pagos"), ("catalog", "0005_opciones_e_imagen")]
    operations = [migrations.RunPython(adelante, migrations.RunPython.noop)]
