<#
.SYNOPSIS
  Carga una copia hecha con copia-seguridad.ps1 (VetStock + Odoo) en los contenedores de Docker.

.DESCRIPTION
  Dos modos:

  -SoloComprobar  NO toca tus datos. Carga la copia en bases temporales, cuenta las filas,
                  las compara con info.txt y borra esas bases temporales. Úsalo para saber si
                  una copia del pendrive está bien antes de necesitarla.

  (sin opción)    Sustituye los datos actuales de VetStock y de Odoo por los de la copia.
                  Antes de empezar:
                    - pide que escribas RESTAURAR para confirmar;
                    - hace automáticamente una copia de lo que hay ahora (carpeta antes-de-restaurar),
                      por si te equivocas de copia.
                  Para el backend y Odoo mientras carga los datos y los vuelve a arrancar al terminar.

  Requisito: los contenedores creados con 'docker compose up -d' (en un ordenador nuevo,
  ejecuta antes 'docker compose up -d --build' una vez, con internet).

.EXAMPLE
  .\scripts\restaurar-copia.ps1 -Origen "E:\vetstock\vetstock-2026-12-10_1830" -SoloComprobar
  .\scripts\restaurar-copia.ps1 -Origen "E:\vetstock\vetstock-2026-12-10_1830"
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$Origen,
    [switch]$SoloComprobar
)

$ErrorActionPreference = "Stop"
$mysql = "vetstock-mysql"
$postgres = "vetstock-postgres"
$odoo = "vetstock-odoo"
$backend = "vetstock-backend"
$baseOdoo = "vetstock_erp"
$tablas = @("pedidos", "lineas_pedido", "usuarios", "clinicas", "productos", "firmas", "pagos", "solicitudes_alta")

function Ejecutar($descripcion, [scriptblock]$orden) {
    Write-Host "  - $descripcion"
    & $orden
    if ($LASTEXITCODE -ne 0) { throw "Ha fallado: $descripcion" }
}

function Comprobar-Contenedor($nombre) {
    # Sin redirigir errores: en PowerShell 5.1 "2>$null" con un fallo de docker corta el script
    $anterior = $ErrorActionPreference; $ErrorActionPreference = "Continue"
    $estado = docker ps --filter "name=^$nombre$" --filter "status=running" --format "{{.Names}}"
    $codigo = $LASTEXITCODE; $ErrorActionPreference = $anterior
    if ($codigo -ne 0 -or $estado -ne $nombre) {
        throw "El contenedor '$nombre' no está en marcha. Abre Docker Desktop y ejecuta 'docker compose up -d' en la carpeta vetstock-manager."
    }
}

function Contar-Filas($base) {
    $resultado = [ordered]@{}
    foreach ($t in $tablas) {
        $resultado[$t] = (docker exec $mysql sh -c "MYSQL_PWD=`$MYSQL_ROOT_PASSWORD mysql -uroot -N $base -e 'SELECT COUNT(*) FROM $t'").Trim()
    }
    return $resultado
}

function Filas-Esperadas() {
    $esperadas = @{}
    $info = Join-Path $Origen "info.txt"
    if (Test-Path $info) {
        foreach ($l in Get-Content -Encoding UTF8 $info) {
            if ($l -match '^\s+([a-z_]+):\s*(\d+)\s*$') { $esperadas[$Matches[1]] = $Matches[2] }
        }
    }
    return $esperadas
}

function Mostrar-Comparacion($filas) {
    $esperadas = Filas-Esperadas
    $todoBien = $true
    foreach ($t in $filas.Keys) {
        $esperado = $esperadas[$t]
        if ($null -eq $esperado) {
            Write-Host ("    {0,-17} {1}" -f $t, $filas[$t])
        } elseif ($esperado -eq $filas[$t]) {
            Write-Host ("    {0,-17} {1}  (igual que en la copia)" -f $t, $filas[$t])
        } else {
            Write-Host ("    {0,-17} {1}  (la copia decía {2})" -f $t, $filas[$t], $esperado) -ForegroundColor Yellow
            $todoBien = $false
        }
    }
    return $todoBien
}

# ---------- Comprobaciones previas ----------
$Origen = (Resolve-Path $Origen).Path
foreach ($archivo in @("vetstock.sql", "odoo.dump")) {
    if (-not (Test-Path (Join-Path $Origen $archivo))) { throw "En '$Origen' falta $archivo. ¿Es la carpeta de una copia?" }
}
$hayAdjuntos = Test-Path (Join-Path $Origen "filestore")
Comprobar-Contenedor $mysql
Comprobar-Contenedor $postgres

Ejecutar "Copiando vetstock.sql al contenedor de MySQL" { docker cp (Join-Path $Origen "vetstock.sql") "${mysql}:/tmp/restaurar.sql" }
Ejecutar "Copiando odoo.dump al contenedor de PostgreSQL" { docker cp (Join-Path $Origen "odoo.dump") "${postgres}:/tmp/restaurar.dump" }

if ($SoloComprobar) {
    # ---------- Modo comprobación: bases temporales, los datos reales no se tocan ----------
    Write-Host "Comprobando la copia (tus datos actuales no se tocan)" -ForegroundColor Cyan
    $tmpMysql = "vetstock_comprobacion"
    $tmpOdoo = "vetstock_erp_comprobacion"
    try {
        Ejecutar "Cargando VetStock en una base temporal" {
            docker exec $mysql sh -c "MYSQL_PWD=`$MYSQL_ROOT_PASSWORD mysql -uroot -e 'DROP DATABASE IF EXISTS $tmpMysql; CREATE DATABASE $tmpMysql CHARACTER SET utf8mb4'"
            if ($LASTEXITCODE -eq 0) { docker exec $mysql sh -c "MYSQL_PWD=`$MYSQL_ROOT_PASSWORD mysql -uroot --default-character-set=utf8mb4 $tmpMysql < /tmp/restaurar.sql" }
        }
        Write-Host "  Filas de VetStock en la copia:"
        $bienMysql = Mostrar-Comparacion (Contar-Filas $tmpMysql)

        Ejecutar "Cargando Odoo en una base temporal" {
            docker exec $postgres dropdb -U odoo --if-exists $tmpOdoo
            if ($LASTEXITCODE -eq 0) { docker exec $postgres createdb -U odoo $tmpOdoo }
            if ($LASTEXITCODE -eq 0) { docker exec $postgres pg_restore -U odoo --no-owner -d $tmpOdoo /tmp/restaurar.dump }
        }
        $pedidosOdoo = (docker exec $postgres psql -U odoo -d $tmpOdoo -Atc "SELECT COUNT(*) FROM sale_order").Trim()
        $contactosOdoo = (docker exec $postgres psql -U odoo -d $tmpOdoo -Atc "SELECT COUNT(*) FROM res_partner").Trim()
        Write-Host "  Odoo en la copia: $pedidosOdoo pedidos de venta y $contactosOdoo contactos"
        if ($hayAdjuntos) {
            $adjuntos = (Get-ChildItem (Join-Path $Origen "filestore") -Recurse -File).Count
            Write-Host "  Adjuntos de Odoo en la copia: $adjuntos archivos"
        } else {
            Write-Host "  La copia no tiene carpeta filestore (adjuntos de Odoo)" -ForegroundColor Yellow
        }
        if ($bienMysql) { Write-Host "La copia se puede restaurar." -ForegroundColor Green }
        else { Write-Host "La copia se carga, pero algunas cifras no coinciden con info.txt." -ForegroundColor Yellow }
    } finally {
        # Se borran solo las bases temporales creadas arriba
        docker exec $mysql sh -c "MYSQL_PWD=`$MYSQL_ROOT_PASSWORD mysql -uroot -e 'DROP DATABASE IF EXISTS $tmpMysql'" | Out-Null
        docker exec $postgres dropdb -U odoo --if-exists $tmpOdoo | Out-Null
        docker exec $mysql rm -f /tmp/restaurar.sql | Out-Null
        docker exec $postgres rm -f /tmp/restaurar.dump | Out-Null
    }
    return
}

# ---------- Restauración real ----------
Write-Host ""
Write-Host "ATENCIÓN: los datos actuales de VetStock y de Odoo se sustituirán por los de" -ForegroundColor Yellow
Write-Host "  $Origen" -ForegroundColor Yellow
Write-Host "Antes se guardará una copia de lo que hay ahora."
$respuesta = Read-Host "Escribe RESTAURAR para continuar (cualquier otra cosa cancela)"
if ($respuesta -cne "RESTAURAR") {
    docker exec $mysql rm -f /tmp/restaurar.sql | Out-Null
    docker exec $postgres rm -f /tmp/restaurar.dump | Out-Null
    Write-Host "Cancelado. No se ha cambiado nada."
    return
}

Write-Host "Guardando una copia de los datos actuales por si acaso..." -ForegroundColor Cyan
& (Join-Path $PSScriptRoot "copia-seguridad.ps1") -Destino (Join-Path (Split-Path $PSScriptRoot -Parent) "copias-seguridad\antes-de-restaurar")

try {
    Write-Host "Restaurando" -ForegroundColor Cyan
    Ejecutar "Parando el backend y Odoo para que nadie escriba mientras tanto" { docker stop $backend $odoo | Out-Null }

    # VetStock: cada tabla de la copia se borra y se vuelve a crear (el volcado lleva DROP TABLE IF EXISTS)
    Ejecutar "Cargando la base de datos de VetStock" {
        docker exec $mysql sh -c "MYSQL_PWD=`$MYSQL_ROOT_PASSWORD mysql -uroot --default-character-set=utf8mb4 vetstock < /tmp/restaurar.sql"
    }

    # Odoo: con Odoo parado se cierra cualquier conexión y se vuelve a crear su base
    Ejecutar "Cargando la base de datos de Odoo" {
        docker exec $postgres psql -U odoo -d postgres -qc "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$baseOdoo' AND pid <> pg_backend_pid()" | Out-Null
        docker exec $postgres dropdb -U odoo --if-exists $baseOdoo
        if ($LASTEXITCODE -eq 0) { docker exec $postgres createdb -U odoo $baseOdoo }
        if ($LASTEXITCODE -eq 0) { docker exec $postgres pg_restore -U odoo --no-owner -d $baseOdoo /tmp/restaurar.dump }
    }

    if ($hayAdjuntos) {
        # "\." copia el contenido de la carpeta, no la carpeta dentro de otra
        Ejecutar "Copiando los adjuntos de Odoo" { docker cp (Join-Path $Origen "filestore\.") "${odoo}:/var/lib/odoo/filestore/$baseOdoo" }
    }
} finally {
    Write-Host "  - Arrancando de nuevo Odoo y el backend"
    docker start $odoo | Out-Null
    if ($hayAdjuntos) { docker exec -u root $odoo chown -R odoo:odoo /var/lib/odoo/filestore | Out-Null }
    docker start $backend | Out-Null
    docker exec $mysql rm -f /tmp/restaurar.sql | Out-Null
    docker exec $postgres rm -f /tmp/restaurar.dump | Out-Null
}

Write-Host "Filas de VetStock después de restaurar:"
$bien = Mostrar-Comparacion (Contar-Filas "vetstock")
if ($bien) { Write-Host "Restauración terminada. Espera un minuto a que arranquen el backend y Odoo." -ForegroundColor Green }
else { Write-Host "Restauración terminada, pero algunas cifras no coinciden con info.txt: revísalo." -ForegroundColor Yellow }
