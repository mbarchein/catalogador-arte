# Catalogador de arte

Aplicación web de inventario y catalogación razonada de la obra de **Alberto Rotili** y **María Ruiz Campins**.

Base de datos unificada para ambos fondos que sirve simultáneamente como:

- **inventario de trabajo** — toma de datos con la obra delante, reordenación física del estudio;
- **catálogo razonado** — investigación documental, procedencia, historial expositivo y bibliográfico;
- **origen de los productos derivados** — catálogo online y catálogo impreso generado vía LaTeX.

## Estado

En producción y en uso. El esquema, las políticas RLS y la aplicación están desplegados, y se sigue
catalogando contra ellos. Lo que queda a medias se lleva en [`CHANGELOG.md`](CHANGELOG.md),
apartado «En marcha».

Hay además una **página pública** del proyecto en
[mbarchein.github.io/catalogador-arte](https://mbarchein.github.io/catalogador-arte/), con capturas
de un fondo inventado; se construye en [`site/`](site/README.md).

## Stack

PWA estática sobre **Supabase** (PostgreSQL gestionado, PostgREST, Auth y Storage), sin servidor de
aplicación propio. Frontend en Vite, React y TypeScript, alojado en Vercel. Imágenes en tres niveles
—miniatura, derivada de consulta y máster de archivo—: las dos primeras en el Storage de Supabase y
el máster en Backblaze B2. Toda la plataforma se gestiona con Terraform en [`infra/`](infra/).

La aplicación es instalable en el móvil, que es el dispositivo del caso de uso principal: catalogar de
pie, con la obra delante. No funciona sin conexión, por decisión explícita.

El razonamiento completo, con las alternativas descartadas, está en
[`docs/decisiones/`](docs/decisiones/). El stack anterior era Django; los documentos originales todavía
lo describen y se conservan tal cual.

> **Aviso de seguridad para quien vaya a tocar el esquema:** al no haber backend, las políticas RLS son
> el único perímetro que protege los datos. Una tabla nueva sin sus políticas es una tabla pública.

## Arranque local

Requiere Docker y `make`. No hace falta instalar Node, Python ni la CLI de Supabase: el stack completo
—Postgres, autenticación, API y frontend— corre en contenedores.

```bash
make up          # levanta todo y crea los usuarios de prueba
make verificar   # infraestructura, tipos, tests de SQL y de frontend
make seguridad   # fallos de seguridad en el código (SAST) y dependencias vulnerables (CVE)
make help        # el resto de comandos
```

Después, http://localhost:5173 con cualquiera de estas cuentas (contraseña `password123`):

| Cuenta | Rol | Qué puede hacer |
|---|---|---|
| `admin@local.test` | Superusuario | Todo |
| `catalogador@local.test` | Catalogador | Crear y editar obra |
| `lector@local.test` | Lector | Solo consultar |

Para probar en el móvil, que es el dispositivo del caso de uso principal, `make movil` explica los dos
pasos. Merece la pena hacerlo pronto: catalogar de pie con una mano se juzga mal desde un escritorio.

Qué hace cada contenedor, y dónde acaba en local lo que en producción va a Supabase y a Backblaze, en
[`docker/README.md`](docker/README.md).

### Trabajar con los datos de producción

Para reproducir algo con el catálogo real delante, `make db-clone` trae los datos de producción y los
carga en local. Necesita `SUPABASE_DB_URL` en `.env` (ver `.env.example`).

```bash
make db-pull            # descarga los datos a volcados/
make db-load            # los carga en local, BORRANDO lo que hubiera; levanta el stack si está parado
make db-clone           # las dos cosas seguidas, levantando el stack si está parado
FOTOS=app make db-clone  # además, las fotografías que la aplicación enseña
FOTOS=todo make db-clone  # y también los másters de archivo (pesan)
```

`db-load` pregunta antes de borrar lo que haya en local. `CONFIRM=yes` se salta la pregunta, para cuando
se encadena con otra cosa: `make db-clone FOTOS=app CONFIRM=yes`.

Viajan las filas, no el esquema: el esquema local sale de `supabase/migrations`, que es la fuente única.
Las contraseñas tampoco viajan — en local todas las cuentas, incluidas las importadas, entran con
`password123`. Las fotografías solo con `FOTOS`, que necesita las credenciales de almacenamiento
descritas en `.env.example`.

El volcado contiene datos reales, con datos personales dentro. `volcados/` está en `.gitignore` y este
repositorio es público: no lo subas.

Cada fichero se descarga una sola vez: un volcado nuevo reutiliza los de los anteriores y solo pide a
Backblaze y a Supabase lo que falta. Los volcados antiguos se pueden borrar sin afectar a los demás, pero
conviene conservar el último que tenga fotografías: sin ninguno, `FOTOS=todo` vuelve a bajarlo todo, y el
tramo gratuito de Backblaze da 1 GB de descarga al día.

## Qué hay construido

Primera entrega: **captura básica de obra**. La tabla Obras con los campos de fase 1 —los que se
rellenan con la pieza delante—, autenticación con tres roles, listado con búsqueda, captura rápida
pensada para el móvil y ficha editable.

Faltan las ocho tablas restantes del esquema (Imágenes, Series, Exposiciones, Bibliografía, las dos
tablas puente, Propietarios/Instituciones y Archivo/Documentación) y, con ellas, la subida de imágenes,
la papelera, el bloqueo de edición y la ficha imprimible con QR.

## Documentación

Toda la documentación del proyecto está en [`docs/`](docs/). Empezar por
[`docs/README.md`](docs/README.md), que explica qué documento es normativo para cada cosa.

## Convenciones de trabajo

Ver [`CLAUDE.md`](CLAUDE.md): idioma, estilo de commits, política de tests y estructura del repositorio.

## Licencia

El **código** de este repositorio es libre, bajo la [licencia MIT](LICENSE).

La licencia **no cubre las obras del catálogo**: las imágenes y los textos sobre la obra de Alberto
Rotili y María Ruiz Campins son propiedad de sus titulares de derechos y no forman parte del
software. Este repositorio público contiene el código de la herramienta; el contenido del catálogo
vive en la base de datos y el almacenamiento de la aplicación, que exigen autenticación.
