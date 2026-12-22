//! Protocolo `cover://` para portadas, banners y logos, con caché en disco.
//!
//! URL desde el frontend (Windows): `http://cover.localhost/steam/<appid>/<cover|cover-hd|hero|logo>`.
//! Orden de búsqueda:
//!   1. Caché propia de LPhoton (`<app_cache_dir>/covers/`).
//!   2. Caché del cliente de Steam (`appcache/librarycache/`): sin red.
//!   3. CDN de Steam; la descarga se guarda en (1).
//! Si nada funciona responde 404 y el frontend muestra un placeholder.
//!
//! `cover-hd` es la misma portada a 600×900. Steam guarda el arte vigente de cada
//! juego en una subcarpeta con su hash, y ese hash también identifica la versión en
//! alta en su CDN: así nunca se mezcla con la portada antigua del juego.

use std::path::{Path, PathBuf};

use tauri::http::{header, Response, StatusCode};
use tauri::{Manager, Runtime, UriSchemeContext, UriSchemeResponder};

use crate::library::{gog, steam};
use crate::AppState;

const STEAM_CDN: &str = "https://cdn.cloudflare.steamstatic.com/steam/apps";
const STEAM_ASSETS: &str = "https://shared.steamstatic.com/store_item_assets/steam/apps";

#[derive(Clone, Copy, PartialEq, Debug)]
enum Kind {
    Cover,
    CoverHd,
    Hero,
    Logo,
}

impl Kind {
    fn name(self) -> &'static str {
        match self {
            Kind::Cover => "cover",
            Kind::CoverHd => "cover-hd",
            Kind::Hero => "hero",
            Kind::Logo => "logo",
        }
    }

    /// Archivos del cliente de Steam, en orden de preferencia (los juegos nuevos usan "capsule").
    fn steam_files(self) -> &'static [&'static str] {
        match self {
            Kind::Cover | Kind::CoverHd => &["library_600x900.jpg", "library_capsule.jpg"],
            Kind::Hero => &["library_hero.jpg"],
            Kind::Logo => &["logo.png"],
        }
    }

    fn cdn_file(self) -> &'static str {
        match self {
            Kind::Cover => "library_600x900.jpg",
            Kind::CoverHd => "library_600x900_2x.jpg",
            Kind::Hero => "library_hero.jpg",
            Kind::Logo => "logo.png",
        }
    }
}

#[derive(Clone, Copy, PartialEq, Debug)]
enum Store {
    Steam,
    Gog,
}

fn parse(path: &str) -> Option<(Store, u32, Kind)> {
    let mut parts = path.trim_matches('/').split('/');
    let store = match parts.next()? {
        "steam" => Store::Steam,
        "gog" => Store::Gog,
        // Epic no tiene API pública de imágenes: el frontend usa el placeholder.
        _ => return None,
    };
    let appid = parts.next()?.parse().ok()?;
    let kind = match parts.next()? {
        "cover" => Kind::Cover,
        "cover-hd" => Kind::CoverHd,
        "hero" => Kind::Hero,
        "logo" => Kind::Logo,
        _ => return None,
    };
    parts.next().is_none().then_some((store, appid, kind))
}

pub fn handle<R: Runtime>(ctx: UriSchemeContext<'_, R>, request: tauri::http::Request<Vec<u8>>, responder: UriSchemeResponder) {
    let app = ctx.app_handle().clone();
    let path = request.uri().path().to_string();
    tauri::async_runtime::spawn(async move {
        let response = match parse(&path) {
            Some((store, appid, kind)) => {
                let state = app.state::<AppState>();
                match resolve(&state, store, appid, kind).await {
                    Some(bytes) => image(bytes),
                    None => status(StatusCode::NOT_FOUND),
                }
            }
            None => status(StatusCode::NOT_FOUND),
        };
        responder.respond(response);
    });
}

async fn resolve(state: &AppState, store: Store, appid: u32, kind: Kind) -> Option<Vec<u8>> {
    let local = match (store, &state.steam_root) {
        (Store::Steam, Some(root)) => {
            kind.steam_files().iter().find_map(|file| steam::local_library_image(root, appid, file))
        }
        _ => None,
    };
    // El hash del arte vigente (si se conoce) forma parte del nombre en la caché:
    // cuando el juego cambia de portada, se vuelve a pedir la versión en alta.
    let hash = if kind == Kind::CoverHd { local.as_deref().and_then(asset_hash) } else { None };
    let cached = cache_path(&state.cache_dir, store, appid, kind, hash.as_deref());
    if let Ok(bytes) = tokio_read(&cached).await {
        return Some(bytes);
    }

    let url = match (store, kind) {
        (Store::Steam, Kind::CoverHd) => hd_cover_url(appid, local.as_deref(), hash.as_deref()),
        (Store::Steam, _) => {
            if let Some(local) = &local {
                if let Ok(bytes) = tokio_read(local).await {
                    return Some(bytes);
                }
            }
            format!("{STEAM_CDN}/{appid}/{}", kind.cdn_file())
        }
        (Store::Gog, Kind::Cover | Kind::Hero) => {
            gog::image_url(&state.http, &appid.to_string(), kind == Kind::Hero).await?
        }
        (Store::Gog, _) => return None,
    };
    let resp = state.http.get(url).send().await.ok()?.error_for_status().ok()?;
    let is_image = resp
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|ct| ct.starts_with("image/"));
    if !is_image {
        return None;
    }
    let bytes = resp.bytes().await.ok()?.to_vec();
    let target = cached.clone();
    let data = bytes.clone();
    let _ = tauri::async_runtime::spawn_blocking(move || {
        if let Some(parent) = target.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        std::fs::write(target, data)
    })
    .await;
    Some(bytes)
}

/// Hash del arte: `librarycache/<appid>/<hash>/library_600x900.jpg`.
fn asset_hash(local: &Path) -> Option<String> {
    let dir = local.parent()?.file_name()?.to_str()?;
    (dir.len() == 40 && dir.bytes().all(|b| b.is_ascii_hexdigit())).then(|| dir.to_string())
}

fn hd_cover_url(appid: u32, local: Option<&Path>, hash: Option<&str>) -> String {
    match (hash, local.and_then(|p| p.file_stem()).and_then(|s| s.to_str())) {
        (Some(hash), Some(stem)) => format!("{STEAM_ASSETS}/{appid}/{hash}/{stem}_2x.jpg"),
        _ => format!("{STEAM_CDN}/{appid}/{}", Kind::CoverHd.cdn_file()),
    }
}

fn cache_path(cache_dir: &Path, store: Store, appid: u32, kind: Kind, hash: Option<&str>) -> PathBuf {
    let prefix = match store {
        Store::Steam => "steam",
        Store::Gog => "gog",
    };
    let version = hash.map(|h| format!("_{}", &h[..8])).unwrap_or_default();
    let extension = if kind == Kind::Logo { "png" } else { "jpg" };
    cache_dir.join("covers").join(format!("{prefix}_{appid}_{}{version}.{extension}", kind.name()))
}

async fn tokio_read(path: &Path) -> std::io::Result<Vec<u8>> {
    let path = path.to_path_buf();
    tauri::async_runtime::spawn_blocking(move || std::fs::read(path))
        .await
        .unwrap_or_else(|e| Err(std::io::Error::other(e.to_string())))
}

fn image(bytes: Vec<u8>) -> Response<Vec<u8>> {
    let mime = if bytes.starts_with(b"\x89PNG") { "image/png" } else { "image/jpeg" };
    Response::builder()
        .header(header::CONTENT_TYPE, mime)
        // La escena 3D usa las imágenes como texturas, y para eso el WebView exige CORS.
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        // Una semana: la caché del WebView evita volver a pedirla.
        .header(header::CACHE_CONTROL, "max-age=604800")
        .body(bytes)
        .unwrap_or_else(|_| status(StatusCode::INTERNAL_SERVER_ERROR))
}

fn status(code: StatusCode) -> Response<Vec<u8>> {
    let mut resp = Response::new(Vec::new());
    *resp.status_mut() = code;
    // Sin esto, una portada que no existe aparece como error de CORS en vez de 404.
    resp.headers_mut().insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, header::HeaderValue::from_static("*"));
    resp
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::{asset_hash, cache_path, hd_cover_url, parse, Kind, Store};

    #[test]
    fn hd_cover_follows_the_current_artwork() {
        let hash = "480bd879ac737921bfa2529a6fea15961267ad21";
        let current = format!("librarycache/3527290/{hash}/library_600x900.jpg");
        let current = Path::new(&current);
        assert_eq!(asset_hash(current).as_deref(), Some(hash));
        assert_eq!(
            hd_cover_url(3_527_290, Some(current), Some(hash)),
            format!("https://shared.steamstatic.com/store_item_assets/steam/apps/3527290/{hash}/library_600x900_2x.jpg")
        );
        // Formato antiguo, sin hash: la ruta clásica del CDN.
        let old = Path::new("librarycache/413150/library_600x900.jpg");
        assert_eq!(asset_hash(old), None);
        assert!(hd_cover_url(413_150, Some(old), None).ends_with("/413150/library_600x900_2x.jpg"));
        let cached = cache_path(Path::new("c"), Store::Steam, 3_527_290, Kind::CoverHd, Some(hash));
        assert!(cached.ends_with("steam_3527290_cover-hd_480bd879.jpg"));
        assert!(cache_path(Path::new("c"), Store::Steam, 10, Kind::Cover, None).ends_with("steam_10_cover.jpg"));
    }

    #[test]
    fn parses_cover_urls() {
        assert!(matches!(parse("/steam/2050650/cover"), Some((super::Store::Steam, 2_050_650, super::Kind::Cover))));
        assert!(matches!(parse("/steam/10/hero"), Some((super::Store::Steam, 10, super::Kind::Hero))));
        assert!(matches!(parse("/gog/1207658924/cover"), Some((super::Store::Gog, 1_207_658_924, super::Kind::Cover))));
        assert!(matches!(parse("/steam/10/logo"), Some((super::Store::Steam, 10, super::Kind::Logo))));
        assert!(matches!(parse("/steam/10/cover-hd"), Some((super::Store::Steam, 10, super::Kind::CoverHd))));
        assert!(parse("/steam/abc/cover").is_none());
        assert!(parse("/steam/10/cover/../../x").is_none());
        assert!(parse("/epic/10/cover").is_none());
    }
}
