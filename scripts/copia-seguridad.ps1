<#
.SYNOPSIS
  Copia de seguridad de los datos de VetStock Manager (MySQL) y de Odoo (PostgreSQL + adjuntos).

.DESCRIPTION
  Solo LEE: no cambia ni borra nada en los contenedores.
  Crea una carpeta con fecha que contiene:
    vetstock.sql   base de datos de VetStock (pedidos, usuarios, firmas, documentos...)
    odoo.dump      base de datos de Odoo (vetstock_erp)
    filestore\     adjuntos de Odoo (documentos de las solicitudes de alta)
    info.txt       fecha, versión del código y número de filas de las tablas principales
  Las contraseñas no aparecen aquí: se usan las que ya tienen los contenedores.
  La carpeta contiene datos de las cuentas: guárdala en un pendrive o en tu Drive, nunca en GitHub.

.EXAMPLE
  .\scripts\copia-seguridad.ps1
  .\scripts\copia-seguridad.ps1 -Destino "E:\vetstock"     # directamente al pendrive
#>
param(
    # Carpeta donde se crea la copia (dentro se crea una subcarpeta con la fecha)
    [string]$Destino = (Join-Path (Split-Path $PSScriptRoot -Parent) "copias-seguridad")
)

$ErrorActionPreference = "Stop"
$mysql = "vetstock-mysql"
$postgres = "vetstock-postgres"
$odoo = "vetstock-odoo"
$baseOdoo = "vetstock_erp"
$tablas = @("pedidos", "lineas_pedido", "usuarios", "clinicas", "productos", "firmas", "pagos", "solicitudes_alta")

function Comprobar-Contenedor($nombre) {
    # Sin redirigir errores: en PowerShell 5.1 "2>$null" con un fallo de docker corta el script
    $anterior = $ErrorActionPreference; $ErrorActionPreference = "Continue"
    $estado = docker ps --filter "name=^$nombre$" --filter "status=running" --format "{{.Names}}"
    $codigo = $LASTEXITCODE; $ErrorActionPreference = $anterior
    if ($codigo -ne 0 -or $estado -ne $nombre) {
        throw "El contenedor '$nombre' no está en marcha. Abre Docker Desktop y ejecuta 'docker compose up -d' en la carpeta vetstock-manager."
    }
}

function Ejecutar($descripcion, [scriptblock]$orden) {
    Write-Host "  - $descripcion"
    & $orden
    if ($LASTEXITCODE -ne 0) { throw "Ha fallado: $descripcion" }
}

Write-Host "Copia de seguridad de VetStock Manager" -ForegroundColor Cyan
Comprobar-Contenedor $mysql
Comprobar-Contenedor $postgres
Comprobar-Contenedor $odoo

$carpeta = Join-Path $Destino ("vetstock-" + (Get-Date -Format "yyyy-MM-dd_HHmm"))
New-Item -ItemType Directory -Force -Path $carpeta | Out-Null
Write-Host "Carpeta: $carpeta"

# 1. MySQL. El volcado se hace dentro del contenedor y se copia el archivo entero, así no se
#    estropean las tildes al pasar por PowerShell. --single-transaction: copia coherente sin parar la app.
Ejecutar "Volcando la base de datos de VetStock (MySQL)" {
    docker exec $mysql sh -c 'MYSQL_PWD=$MYSQL_ROOT_PASSWORD mysqldump -uroot --single-transaction --routines --triggers --default-character-set=utf8mb4 --no-tablespaces vetstock > /tmp/vetstock.sql'
}
Ejecutar "Copiando vetstock.sql" { docker cp "${mysql}:/tmp/vetstock.sql" (Join-Path $carpeta "vetstock.sql") }
docker exec $mysql rm -f /tmp/vetstock.sql | Out-Null

# 2. Odoo: base de datos (formato comprimido de PostgreSQL) y adjuntos
Ejecutar "Volcando la base de datos de Odoo (PostgreSQL)" {
    docker exec $postgres pg_dump -U odoo -Fc -f /tmp/odoo.dump $baseOdoo
}
Ejecutar "Copiando odoo.dump" { docker cp "${postgres}:/tmp/odoo.dump" (Join-Path $carpeta "odoo.dump") }
docker exec $postgres rm -f /tmp/odoo.dump | Out-Null

Ejecutar "Copiando los adjuntos de Odoo" {
    docker cp "${odoo}:/var/lib/odoo/filestore/$baseOdoo" (Join-Path $carpeta "filestore")
}

# 3. Resumen: sirve para comprobar la copia al restaurarla
$lineas = @(
    "Copia de seguridad de VetStock Manager",
    "Fecha: $(Get-Date -Format 'dd/MM/yyyy HH:mm')",
    "Código: rama $(git -C (Split-Path $PSScriptRoot -Parent) branch --show-current 2>$null), commit $(git -C (Split-Path $PSScriptRoot -Parent) log -1 --format='%h' 2>$null)",
    "",
    "Filas en VetStock (MySQL):"
)
foreach ($t in $tablas) {
    $n = docker exec $mysql sh -c "MYSQL_PWD=`$MYSQL_ROOT_PASSWORD mysql -uroot -N vetstock -e 'SELECT COUNT(*) FROM $t'"
    $lineas += "  ${t}: $n"
}
$lineas | Set-Content -Encoding UTF8 (Join-Path $carpeta "info.txt")

$tamano = (Get-ChildItem $carpeta -Recurse -File | Measure-Object Length -Sum).Sum / 1MB
Write-Host ("Copia terminada ({0:N1} MB)." -f $tamano) -ForegroundColor Green
Write-Host "Para comprobarla sin tocar tus datos:"
Write-Host "  .\scripts\restaurar-copia.ps1 -Origen `"$carpeta`" -SoloComprobar"
