# LPhoton

**Launcher de escritorio para Windows que une tus juegos de Steam, Epic Games y GOG en una sola biblioteca.** No tiene anuncios, consume pocos recursos e inicia tus juegos en la menor cantidad de clics.

![Biblioteca de LPhoton](docs/capturas-0.11/biblioteca.jpg)

> Proyecto del **Electivo I: Taller de UI y UX (UCM)**. Diseño de Luis Barrios Urbina y Alan Troncoso Jara.
> Las capturas usan el modo demo, con portadas de muestra dibujadas por código.

## Descargar

**[Descargar LPhoton 0.11.0 para Windows](https://github.com/GuerreroSD/lphoton/releases/download/v0.11.0/LPhoton_0.11.0_x64_portable.exe)** · gratis y de código abierto, para Windows 10 u 11 de 64 bits.

Es **portable**: un solo `.exe` que se abre sin instalar.

1. Si tienes otra versión de LPhoton abierta, ciérrala del todo: clic derecho en su ícono de la bandeja → **Salir**.
2. Abre el archivo descargado. No está firmado, así que Windows puede mostrar el aviso "Windows protegió su PC": elige **Más información** y luego **Ejecutar de todas formas**.
3. **Inicia sesión con Steam** (o continúa con un perfil local) y vincula las plataformas que tengas instaladas (Steam, Epic Games o GOG Galaxy).

> **¿Por qué no hay instalador?** Windows Defender marcó como sospechoso el instalador sin firma de la 0.10.0 (el programa en sí no), así que se publica solo el `.exe`. Mientras no haya instalador, LPhoton no se actualiza solo: las versiones nuevas se descargan de aquí. Si prefieres instalarlo, el último instalador es el de la [versión 0.9.0](https://github.com/GuerreroSD/lphoton/releases/tag/v0.9.0), con el diseño anterior y sin el login con Steam.

---

## Por qué LPhoton

Si tienes poco tiempo para jugar, no quieres perderlo cerrando publicidad, esperando launchers pesados o buscando en foros cómo arreglar un error. LPhoton se basa en dos principios:

- **Eficiencia:** el bajo consumo de recursos va antes que los adornos visuales.
- **Respeto por tu tiempo:** sin tienda, banners ni ventanas emergentes, con navegación directa.

## Funciones

| | |
|---|---|
| **Biblioteca unificada** | Junta Steam, Epic Games y GOG. Si un juego está en dos tiendas, aparece una sola vez con ambos íconos. Se recorre como un **río** en 3D, donde la profundidad es el tiempo desde que jugaste, o como un **muro** con todas las portadas. Tiene filtros por plataforma, instalados, sin estrenar y recientes. |
| **Búsqueda** | Basta con empezar a escribir. Entiende siglas (`gta`), errores de tipeo, frases (`instalados sin estrenar`, `menos de 5 horas`) y órdenes (`jugar stray`, `tema claro`). |
| **Inicio silencioso** | Abre el cliente de la tienda en segundo plano, sin ventanas, y lanza el juego. El viaje acelera con eventos reales: cliente iniciado → licencia validada → juego detectado → modo ligero. |
| **Modo ligero** | Mientras juegas, baja la prioridad y libera la RAM de los procesos auxiliares (`steamwebhelper.exe` y similares). Al cerrar el juego, todo vuelve a la normalidad. Nunca toca el proceso principal del cliente, para no romper el DRM ni el guardado en la nube. |
| **Instalar juegos** | Para los juegos que tienes pero no están instalados, el botón **INSTALAR** abre la descarga en su tienda. En Steam, la ficha muestra el progreso real de la descarga. |
| **Comunidad** | Por cada juego tienes un enlace directo a PCGamingWiki y tus propias soluciones y mods, ordenados por votos. |
| **Bandeja del sistema** | Al jugar, LPhoton pasa a la bandeja y cierra su ventana para liberar memoria. Se vuelve a abrir con un clic en el ícono. |
| **Configuraciones** | Modo ligero (preguntar, siempre o nunca) y la lista de procesos que se aligeran, tema claro u oscuro, iniciar con Windows (desactivado por defecto) y rutas de instalación. |
| **Perfil** | Total de juegos y horas jugadas sumadas de todas las tiendas, desglose por plataforma, tus juegos más jugados y un espectro con una línea de luz por juego. |
| **Teclado y mando** | Todo se maneja con el teclado. Con un mando de Xbox o PlayStation se recorre la biblioteca, se abren las fichas y se juega. Los controles están en Configuraciones. |
| **Equipos modestos** | La escena 3D se detiene cuando no la usas, baja su resolución si el equipo no da abasto y se puede apagar: queda una grilla liviana con las mismas funciones. |
| **Iniciar sesión con Steam** | Inicias sesión en la página oficial de Steam, en tu navegador; LPhoton recibe solo tu cuenta verificada, tu nombre y tu avatar públicos. Sin Steam, puedes entrar con un perfil local. |
| **Actualizaciones** | LPhoton busca versiones nuevas en GitHub al iniciar y las instala con un clic. Cada instalador viene firmado y se verifica antes de instalarse. |

## Capturas

| Ficha del juego | Muro |
|---|---|
| ![Ficha](docs/capturas-0.11/ficha.jpg) | ![Muro](docs/capturas-0.11/muro.jpg) |
| **Iniciando el juego** | **¿Optimizar RAM?** |
| ![Inicio del juego](docs/capturas-0.11/carga.jpg) | ![Diálogo](docs/capturas-0.11/dialogo.jpg) |
| **Búsqueda** | **Perfil** |
| ![Búsqueda](docs/capturas-0.11/busqueda.jpg) | ![Perfil](docs/capturas-0.11/perfil.jpg) |
| **Foros** | **Configuraciones** |
| ![Foros](docs/capturas-0.11/foros.jpg) | ![Configuraciones](docs/capturas-0.11/configuraciones.jpg) |
| **Login** | **Tema claro** |
| ![Login](docs/capturas-0.11/login.jpg) | ![Tema claro](docs/capturas-0.11/biblioteca-claro.jpg) |

<details>
<summary><b>Diseño de las versiones 0.9.0 y 0.10.0</b></summary>

| Biblioteca | Ficha del juego |
|---|---|
| ![Biblioteca 0.9](docs/capturas-0.9/biblioteca.png) | ![Ficha 0.9](docs/capturas-0.9/ficha.png) |
| **¿Optimizar RAM?** | **Iniciando el juego** |
| ![Diálogo 0.9](docs/capturas-0.9/dialogo.png) | ![Pantalla de carga 0.9](docs/capturas-0.9/carga.png) |
| **Instalar con progreso** | **Foros** |
| ![Instalar 0.9](docs/capturas-0.9/instalar.png) | ![Foros 0.9](docs/capturas-0.9/foros.png) |
| **Configuraciones** | **Perfil** |
| ![Configuraciones 0.9](docs/capturas-0.9/configuraciones.png) | ![Perfil 0.9](docs/capturas-0.9/perfil.png) |
| **Modo claro** | **Login** |
| ![Modo claro 0.9](docs/capturas-0.9/biblioteca-claro.png) | ![Login 0.9](docs/capturas-0.9/login.png) |

</details>

<details>
<summary><b>Diseño anterior (hasta la versión 0.8.0)</b></summary>

Así se veía LPhoton antes del rediseño de la versión 0.9.0, siguiendo las maquetas originales.

| Biblioteca | Ficha del juego |
|---|---|
| ![Biblioteca, diseño anterior](docs/capturas/biblioteca.png) | ![Ficha, diseño anterior](docs/capturas/ficha.png) |
| **¿Optimizar RAM?** | **Iniciando el juego** |
| ![Diálogo, diseño anterior](docs/capturas/dialogo.png) | ![Pantalla de carga, diseño anterior](docs/capturas/carga.png) |
| **Instalar con progreso** | **Foros** |
| ![Instalar, diseño anterior](docs/capturas/instalar.png) | ![Foros, diseño anterior](docs/capturas/foros.png) |
| **Configuraciones** | **Perfil** |
| ![Configuraciones, diseño anterior](docs/capturas/configuraciones.png) | ![Perfil, diseño anterior](docs/capturas/perfil.png) |
| **Modo claro** | **Login** |
| ![Modo claro, diseño anterior](docs/capturas/biblioteca-claro.png) | ![Login, diseño anterior](docs/capturas/login.png) |

</details>

## Rendimiento

Mediciones reales (detalle en [`docs/rendimiento.md`](docs/rendimiento.md)). El arranque y la ventana abierta se midieron con la 0.11.0; el modo ligero, con la 0.8.0.

| Requisito | Meta | Medido |
|---|---|---|
| **RNF7**: arranque hasta ver la biblioteca | < 4 s | **0,6 – 0,8 s** (155 juegos) |
| **RNF6**: RAM de LPhoton mientras juegas | < 100 MB | **24 – 45 MB** |
| Ventana abierta, en reposo (incluye WebView2) | — | **515 – 545 MB** de RAM y 0 % de CPU |
| Modo ligero (God of War Ragnarök) | — | **762 MB** liberados de Steam |

## Instalación

Sigue los pasos de [Descargar](#descargar). Si prefieres compilarlo tú, mira [Compilar el instalador](#compilar-el-instalador).

**Requisitos:** Windows 10 u 11 (x64) con WebView2, que ya viene incluido en Windows 11. Para que una plataforma aparezca, su cliente (Steam, Epic Games Launcher o GOG Galaxy) debe estar instalado en el equipo.

### Steam: ver también los juegos no instalados

Sin configurar nada, LPhoton muestra los juegos de Steam **instalados** (los lee de los archivos locales). Para ver **toda** tu biblioteca, con horas jugadas, y poder instalar desde LPhoton:

1. Consigue una API key en <https://steamcommunity.com/dev/apikey>. Steam exige tener activo el Autenticador Móvil de Steam Guard.
2. Pégala en **Configuraciones → Steam**.

La key se guarda en el **Administrador de credenciales de Windows**, nunca en texto plano.

> **¿Por qué mis horas no coinciden con Steam?** Sin API key, LPhoton lee las horas que el cliente de Steam guardó **en este PC** (`localconfig.vdf`). Ese archivo no siempre tiene el total de la cuenta: puede faltar el tiempo jugado en otros equipos, en Steam Deck o antes de reinstalar Steam. Con la API key, las horas salen de la cuenta y coinciden con Steam.

> **Epic Games** no tiene una API pública, así que solo se muestran los juegos instalados. **GOG** lee la base de datos de GOG Galaxy, que incluye también los no instalados.

## Desarrollo

### Requisitos

- [Node.js](https://nodejs.org/) 20 o superior
- [Rust](https://rustup.rs/) estable, con el toolchain MSVC
- Los [requisitos de Tauri 2 para Windows](https://v2.tauri.app/start/prerequisites/): Microsoft C++ Build Tools y WebView2

### Comandos

```bash
npm install            # dependencias del frontend
npm run tauri dev      # app de escritorio con recarga en caliente
npm run dev            # solo la interfaz en el navegador (modo demo con datos simulados)
```

| Comando | Qué hace |
|---|---|
| `npm run typecheck` | Revisa los tipos de TypeScript |
| `npm run lint` | Ejecuta ESLint |
| `cd src-tauri && cargo test` | Corre las pruebas unitarias de Rust |

En el navegador (`npm run dev`), la app usa el **modo demo**: datos simulados de `src/mock/`, sin acceso a Steam, Epic ni GOG. Sirve para trabajar la interfaz sin compilar Rust.

### Compilar el instalador

```bash
npm run tauri build
```

El instalador NSIS queda en `src-tauri/target/release/bundle/nsis/LPhoton_<versión>_x64-setup.exe`.

### Publicar una versión

Las actualizaciones automáticas necesitan que el instalador vaya firmado con la clave del proyecto (no es la firma de código de Windows; es la del actualizador de Tauri).

1. Sube la versión en `package.json`, `src-tauri/tauri.conf.json` y `src-tauri/Cargo.toml`, y agrega la entrada en `CHANGELOG.md`.
2. Compila con la clave privada (nunca se sube al repositorio):

   ```bash
   TAURI_SIGNING_PRIVATE_KEY="$USERPROFILE/.tauri/lphoton-updater.key" TAURI_SIGNING_PRIVATE_KEY_PASSWORD="" npm run tauri build
   node scripts/updater-manifest.mjs   # crea latest.json junto al instalador
   ```

3. Crea el release `v<versión>` en GitHub con `LPhoton_<versión>_x64-setup.exe`, su `.sig` y `latest.json`. Las copias instaladas leen `releases/latest/download/latest.json`.

**Solo el portable**, sin instalador (como la 0.11.0):

```bash
RUSTFLAGS='--remap-path-prefix=C:\Users\<usuario>=~' npm run tauri build -- --no-bundle
```

`RUSTFLAGS` evita que las rutas de tu equipo queden dentro del archivo. Sube `src-tauri/target/release/lphoton.exe` como `LPhoton_<versión>_x64_portable.exe`, junto a un `latest.json` con `{"version": "<versión>", "platforms": {}}`: así **Buscar actualizaciones** puede responder que LPhoton está al día.

> Si se pierde la clave privada, las copias ya instaladas no podrán actualizarse solas: habrá que generar otra y reinstalar a mano. Guarda un respaldo de `lphoton-updater.key` fuera del equipo.

### Stack

- **[Tauri 2](https://tauri.app/)**: backend en Rust y WebView2 del sistema. Con Electron no se cumpliría el RNF6, porque solo en reposo usa más de 150 MB.
- **React 18 + TypeScript + Vite** en la interfaz, con **Zustand** para el estado y **CSS Modules** con tokens de diseño (`src/styles/tokens.css`).
- **WebGL2** sin librerías para la escena 3D (`src/engine/`).
- **Crates de Rust:**
  - `rusqlite`: caché local
  - `sysinfo` y `windows`: procesos, prioridad, memoria y mandos
  - `keyring`: credenciales
  - `winreg`: registro de Windows
  - `reqwest`: Steam Web API y GOG

### Estructura

```
src/                      Interfaz (React)
├── engine/               Escena 3D: cámara, disposición de las portadas, texturas y shaders
├── components/           Botones, navbar, logo, diálogo, línea de tiempo…
├── screens/              Login, Biblioteca, Ficha, Carga, Foros, Configuraciones, Perfil
├── lib/                  Wrappers de los comandos de Rust (con modo demo), búsqueda, mando y tema
├── store/                Estado global (Zustand)
├── styles/tokens.css     Colores, tipografías y espaciado (única fuente de estilos)
└── mock/                 Datos simulados para el modo demo

src-tauri/src/            Backend (Rust)
├── library/              Lectores de Steam (VDF/ACF + Web API), Epic (.item) y GOG (Galaxy) + fusión
├── launcher.rs           Inicio silencioso y vigilancia del juego (eventos de progreso)
├── lightmode.rs          Modo ligero: prioridad IDLE + EmptyWorkingSet, y restauración
├── tray.rs               Bandeja del sistema y ciclo de vida de la ventana
├── covers.rs             Protocolo cover:// con caché de portadas, banners y logos en disco
├── community.rs          Soluciones y mods con votos
├── system.rs             Iniciar con Windows y rutas de instalación
├── db.rs                 Caché SQLite
└── platform/windows.rs   Llamadas a la API de Windows
```

## Documentación

- [`LPHOTON.md`](LPHOTON.md): especificación completa (requisitos, sistema de diseño, pantallas, backend y plan por fases)
- [`CHANGELOG.md`](CHANGELOG.md): cambios de cada versión
- [`docs/rendimiento.md`](docs/rendimiento.md): mediciones de RNF6 y RNF7
- [`docs/maquetas/`](docs/maquetas): maquetas originales (el diseño hasta la versión 0.8.0)
- [`docs/guia-de-estilos.pdf`](docs/guia-de-estilos.pdf): guía de estilos

## Privacidad

LPhoton no tiene cuentas propias, servidores ni telemetría. La biblioteca, las portadas, tus soluciones y la configuración se guardan solo en tu equipo.

- **Iniciar sesión con Steam** usa OpenID, el sistema oficial de Steam: escribes tu contraseña en steamcommunity.com, nunca en LPhoton. LPhoton solo recibe tu SteamID y lee tu nombre y avatar públicos. No guarda tokens ni contraseñas.
- Las demás conexiones van a las APIs públicas de Steam y GOG (biblioteca, descripciones y portadas) y a GitHub, para buscar actualizaciones.

## Licencia

[MIT](LICENSE) © 2026 Luis Barrios Urbina y Alan Troncoso Jara. Puedes usar, modificar y redistribuir LPhoton libremente, manteniendo el aviso de autoría. Steam, Epic Games y GOG son marcas de sus dueños; LPhoton no está afiliado a ellos.
