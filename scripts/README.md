# Scripts

## Pruebas

Las pruebas del recorrido completo son pruebas JUnit de integración que
arrancan la aplicación y usan MySQL real (base `vetstock_test`, que se crea
sola). Se ejecutan con:

```bash
cd backend
mvnw.cmd test
```

Qué comprueban y cómo se interpretan: [`docs/pruebas.md`](../docs/pruebas.md).
Los scripts de prueba antiguos se eliminaron (siguen en el historial de Git);
ver [`historico/`](../historico/README.md).

## arrancar_odoo.sh

Prepara un servidor Odoo 18 de pruebas para la integración ERP **opcional**
(adaptador `ODOO_MODO=REAL`). No es necesario para el recorrido principal: por
defecto se usa el adaptador simulado.

## copia-seguridad.ps1 y restaurar-copia.ps1

Copia de los datos de VetStock (MySQL) y de Odoo (base de datos y adjuntos) para llevarlos a otro
ordenador, por ejemplo el día de la presentación. Instrucciones completas en
[`docs/instalacion-windows.md`](../docs/instalacion-windows.md), apartado 9.

- `copia-seguridad.ps1 [-Destino carpeta]`: solo lee. Crea `vetstock-AAAA-MM-DD_HHMM` con
  `vetstock.sql`, `odoo.dump`, `filestore\` e `info.txt`.
- `restaurar-copia.ps1 -Origen carpeta -SoloComprobar`: carga la copia en bases temporales,
  compara las cifras y las borra. No toca los datos reales.
- `restaurar-copia.ps1 -Origen carpeta`: sustituye los datos actuales. Pide escribir `RESTAURAR`
  y antes guarda una copia de lo que había.

Las contraseñas no están en los scripts: se usan las de los contenedores. Las copias contienen
datos de las cuentas y no deben subirse a GitHub (la carpeta `copias-seguridad/` está ignorada).
