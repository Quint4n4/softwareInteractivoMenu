"""Copia todas las tablas a otro esquema de la misma base, antes de una
migración que cambia datos. Protege de una migración equivocada, no de perder el
servidor: para eso hace falta un respaldo aparte.
"""
import re

from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction


class Command(BaseCommand):
    help = "Copia los datos de la base a un esquema nuevo (solo PostgreSQL)."

    def add_arguments(self, parser):
        parser.add_argument("nombre", help="Esquema destino, ej. copia_20261230")

    def handle(self, *args, nombre, **options):
        if connection.vendor != "postgresql":
            raise CommandError("Solo funciona con PostgreSQL.")
        if not re.fullmatch(r"copia_[a-z0-9_]{1,40}", nombre):
            raise CommandError("El nombre debe ser copia_ más letras, números o _.")

        q = connection.ops.quote_name
        with transaction.atomic(), connection.cursor() as c:
            c.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
            c.execute("SELECT 1 FROM pg_namespace WHERE nspname = %s", [nombre])
            if c.fetchone():
                # Un segundo despliegue no debe pisar la copia buena.
                self.stdout.write(f"{nombre} ya existe; se conserva.")
                return
            c.execute("SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1")
            tablas = [t for (t,) in c.fetchall()]
            if not tablas:
                raise CommandError("No hay tablas que copiar.")
            c.execute(f"CREATE SCHEMA {q(nombre)}")
            filas = 0
            for t in tablas:
                c.execute(f"CREATE TABLE {q(nombre)}.{q(t)} AS TABLE public.{q(t)}")
                c.execute(f"SELECT (SELECT count(*) FROM {q(nombre)}.{q(t)}), (SELECT count(*) FROM public.{q(t)})")
                copiadas, originales = c.fetchone()
                if copiadas != originales:
                    raise CommandError(f"{t}: se copiaron {copiadas} de {originales} filas.")
                filas += copiadas
        self.stdout.write(self.style.SUCCESS(f"Copia {nombre}: {len(tablas)} tablas, {filas} filas."))
