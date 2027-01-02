use reqwest::{redirect::Policy, Client, Method, StatusCode};
use scraper::{Html, Selector};
use serde::Serialize;
use std::{
    collections::HashMap,
    sync::{Mutex, OnceLock},
    time::{Duration, Instant},
};
use url::Url;

const MAX_HTML_BYTES: usize = 1_500_000;
const MAX_ROBOTS_BYTES: usize = 100_000;

#[derive(Clone, Copy)]
struct CatalogSite {
    id: &'static str,
    origin: &'static str,
    host: &'static str,
}

const SITES: &[CatalogSite] = &[
    CatalogSite { id: "mp3party", origin: "https://mp3party.net", host: "mp3party.net" },
    CatalogSite { id: "vipmuz-net", origin: "https://vipmuz.net", host: "vipmuz.net" },
    CatalogSite { id: "vipmuzic", origin: "https://vipmuzic.ru", host: "vipmuzic.ru" },
    CatalogSite { id: "muzsky", origin: "https://muzsky.net", host: "muzsky.net" },
    CatalogSite { id: "muzfrog", origin: "https://one.muzfrog.com", host: "muzfrog.com" },
    CatalogSite { id: "muzbab", origin: "https://one.muzbab.net", host: "muzbab.net" },
    CatalogSite { id: "mp3teka", origin: "https://mp3teka.com", host: "mp3teka.com" },
    CatalogSite { id: "soundtivo", origin: "https://soundtivo.com", host: "soundtivo.com" },
    CatalogSite { id: "audset", origin: "https://audset.ru", host: "audset.ru" },
    CatalogSite { id: "tunemir", origin: "https://tunemir.com", host: "tunemir.com" },
    CatalogSite { id: "hitmo", origin: "https://hitmo.club", host: "hitmo.club" },
    CatalogSite { id: "hitmo-net", origin: "https://music.hitmo.net", host: "music.hitmo.net" },
    CatalogSite { id: "muzfine", origin: "https://muzfine.net", host: "muzfine.net" },
    CatalogSite { id: "zzz-fm", origin: "https://zzz.fm", host: "zzz.fm" },
    CatalogSite { id: "zunor", origin: "https://zunor.net", host: "zunor.net" },
    CatalogSite { id: "musify-club", origin: "https://musify.club", host: "musify.club" },
    CatalogSite { id: "mp3uk", origin: "https://mp3uk.net", host: "mp3uk.net" },
    CatalogSite { id: "mp3uk-platina", origin: "https://platina.mp3uk.net", host: "platina.mp3uk.net" },
    CatalogSite { id: "muzze", origin: "https://muzze.net", host: "muzze.net" },
    CatalogSite { id: "mp3phoenix", origin: "https://mp3phoenix.net", host: "mp3phoenix.net" },
    CatalogSite { id: "vol-az", origin: "https://vol.az", host: "vol.az" },
    CatalogSite { id: "muzokey", origin: "https://muzokey.net", host: "muzokey.net" },
    CatalogSite { id: "mp3-pm", origin: "https://mp3.pm", host: "mp3.pm" },
    CatalogSite { id: "muzub", origin: "https://muzub.net", host: "muzub.net" },

    CatalogSite { id: "zvyki", origin: "https://zvyki.com", host: "zvyki.com" },
    CatalogSite { id: "soundloud", origin: "https://soundloud.net", host: "soundloud.net" },
    CatalogSite { id: "muzpops", origin: "https://muzpops.net", host: "muzpops.net" },
    CatalogSite { id: "muz-top", origin: "https://muz-top.me", host: "muz-top.me" },
    CatalogSite { id: "trekua", origin: "https://trekua.com", host: "trekua.com" },
    CatalogSite { id: "muz-moscow", origin: "https://muz.moscow", host: "muz.moscow" },
    CatalogSite { id: "minatrix", origin: "https://minatrix.fm", host: "minatrix.fm" },
    CatalogSite { id: "ezov", origin: "https://ezov.net", host: "ezov.net" },
    CatalogSite { id: "muzreload", origin: "https://muzreload.com", host: "muzreload.com" },
    CatalogSite { id: "rivrox", origin: "https://rivrox.com", host: "rivrox.com" },
    CatalogSite { id: "mixfolder", origin: "https://mixfolder.com", host: "mixfolder.com" },
    CatalogSite { id: "showbiza", origin: "https://showbiza.com", host: "showbiza.com" },
    CatalogSite { id: "audiomack", origin: "https://audiomack.com", host: "audiomack.com" },
    CatalogSite { id: "hearthis", origin: "https://hearthis.at", host: "hearthis.at" },
    CatalogSite { id: "mixcloud", origin: "https://mixcloud.com", host: "mixcloud.com" },
    CatalogSite { id: "hasenchat", origin: "https://hasenchat.com", host: "hasenchat.com" },
    CatalogSite { id: "the-wave", origin: "https://thewave-music.com", host: "thewave-music.com" },
    CatalogSite { id: "dogmazic", origin: "https://dogmazic.net", host: "dogmazic.net" },

    CatalogSite { id: "izvuch", origin: "https://i.zvuch.com", host: "i.zvuch.com" },
    CatalogSite { id: "muzmos", origin: "https://muzmos.org", host: "muzmos.org" },
    CatalogSite { id: "muzofond-fm", origin: "https://muzofond.fm", host: "muzofond.fm" },
    CatalogSite { id: "vkmusic", origin: "https://vkmusic.me", host: "vkmusic.me" },
    CatalogSite { id: "mp3kino", origin: "https://mp3kino.net", host: "mp3kino.net" },
    CatalogSite { id: "mp3ru", origin: "https://mp3.ru", host: "mp3.ru" },
    CatalogSite { id: "vip-music", origin: "https://vip-music.net", host: "vip-music.net" },
    CatalogSite { id: "top-hit-ua", origin: "https://top-hit.org.ua", host: "top-hit.org.ua" },
    CatalogSite { id: "allmp3", origin: "https://allmp3.in", host: "allmp3.in" },
    CatalogSite { id: "mp3mag", origin: "https://mp3mag.net", host: "mp3mag.net" },
    CatalogSite { id: "free-music-ws", origin: "https://free-music.ws", host: "free-music.ws" },
    CatalogSite { id: "mp3park", origin: "https://mp3park.net", host: "mp3park.net" },
    CatalogSite { id: "music-fc", origin: "https://music-fc.ru", host: "music-fc.ru" },
    CatalogSite { id: "lyrics-pesni", origin: "https://lyrics-pesni.com", host: "lyrics-pesni.com" },
    CatalogSite { id: "drivemusic", origin: "https://drivemusic.club", host: "drivemusic.club" },
];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogSearchPayload {
    source_id: String,
    page_url: String,
    html: String,
}

#[derive(Clone)]
struct CachedPreflight {
    expires_at: Instant,
    robots: String,
    homepage: String,
}

static PREFLIGHT_CACHE: OnceLock<Mutex<HashMap<String, CachedPreflight>>> = OnceLock::new();

/// Search URLs worth trying for a catalogue, best guess first.
///
/// Most of these engines accept `/search?q=`, so a generic list is tried in
/// order and the first page that looks like a result list is used. Form
/// discovery on the homepage is only the last resort.
fn search_paths(id: &str) -> Vec<&'static str> {
    let specific: Option<&'static str> = match id {
        "musify-club" => Some("/search?query={q}"),
        "muzofond-fm" => Some("/search?q={q}"),
        "minatrix" => Some("/search?q={q}"),
        "zvyki" => Some("/search?q={q}"),
        _ => None,
    };

    let mut paths: Vec<&'static str> = Vec::new();
    if let Some(path) = specific {
        paths.push(path);
    }
    for path in [
        "/search?q={q}",
        "/search/?q={q}",
        "/poisk?q={q}",
        "/find?q={q}",
        "/search?text={q}",
        "/search?search={q}",
    ] {
        if !paths.contains(&path) {
            paths.push(path);
        }
    }
    paths
}

/// Cheap "does this look like a results page" check: a 404 or a homepage has no
/// track links and no media, a real result list has plenty.
fn search_page_score(html: &str) -> usize {
    let lower = html.to_ascii_lowercase();
    let mut score = 0;
    for needle in ["/song/", "/track/", "/music/", "/mp3/", "data-mp3", "<audio", ".mp3", "duration"] {
        score += lower.matches(needle).count().min(25);
    }
    score
}

fn cache() -> &'static Mutex<HashMap<String, CachedPreflight>> {
    PREFLIGHT_CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn host_matches(actual: &str, expected: &str) -> bool {
    actual.eq_ignore_ascii_case(expected)
        || actual.to_ascii_lowercase().ends_with(&format!(".{}", expected.to_ascii_lowercase()))
}

fn build_client(site: CatalogSite) -> Result<Client, String> {
    let allowed_host = site.host.to_string();
    Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36")
        .timeout(Duration::from_secs(9))
        .connect_timeout(Duration::from_secs(5))
        .redirect(Policy::custom(move |attempt| {
            if attempt.previous().len() >= 4 {
                return attempt.stop();
            }
            match attempt.url().host_str() {
                Some(host) if host_matches(host, &allowed_host) => attempt.follow(),
                _ => attempt.stop(),
            }
        }))
        .build()
        .map_err(|error| format!("Не удалось создать HTTP-клиент: {error}"))
}

async fn read_bounded(response: reqwest::Response, limit: usize) -> Result<String, String> {
    if let Some(length) = response.content_length() {
        if length > limit as u64 {
            return Err("Страница каталога слишком большая.".to_string());
        }
    }

    let bytes = response
        .bytes()
        .await
        .map_err(|error| format!("Не удалось прочитать ответ каталога: {error}"))?;
    if bytes.len() > limit {
        return Err("Страница каталога слишком большая.".to_string());
    }

    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

/// robots.txt alone. Search templates are tried with just this, so a source does
/// not pay for a homepage download it will never parse.
async fn fetch_robots(client: &Client, site: CatalogSite) -> Result<String, String> {
    let origin = Url::parse(site.origin).map_err(|error| format!("Некорректный адрес источника: {error}"))?;
    let robots_url = origin
        .join("/robots.txt")
        .map_err(|error| format!("Некорректный адрес robots.txt: {error}"))?;

    let robots_response = client
        .get(robots_url)
        .header("Accept", "text/plain,*/*;q=0.5")
        .send()
        .await
        .map_err(|error| format!("Не удалось проверить robots.txt: {error}"))?;

    let robots_status = robots_response.status();
    let robots_final_host = robots_response.url().host_str().unwrap_or_default();
    if !host_matches(robots_final_host, site.host) {
        return Err("robots.txt перенаправил на другой домен.".to_string());
    }

    let robots = if robots_status == StatusCode::NOT_FOUND || robots_status == StatusCode::GONE {
        String::new()
    } else if robots_status.is_success() {
        read_bounded(robots_response, MAX_ROBOTS_BYTES).await?
    } else {
        return Err(format!("robots.txt ответил HTTP {robots_status}."));
    };

    Ok(robots)
}

async fn fetch_preflight(client: &Client, site: CatalogSite) -> Result<CachedPreflight, String> {
    let robots = fetch_robots(client, site).await?;

    let home_response = client
        .get(site.origin)
        .header("Accept", "text/html,application/xhtml+xml")
        .send()
        .await
        .map_err(|error| format!("Главная страница недоступна: {error}"))?;

    if !home_response.status().is_success() {
        return Err(format!("Главная страница ответила HTTP {}.", home_response.status()));
    }
    let final_host = home_response.url().host_str().unwrap_or_default();
    if !host_matches(final_host, site.host) {
        return Err("Главная страница перенаправила на другой домен.".to_string());
    }
    let content_type = home_response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !content_type.is_empty()
        && !content_type.contains("text/html")
        && !content_type.contains("application/xhtml+xml")
    {
        return Err("Источник вернул не HTML-страницу.".to_string());
    }
    let homepage = read_bounded(home_response, MAX_HTML_BYTES).await?;

    Ok(CachedPreflight {
        expires_at: Instant::now() + Duration::from_secs(300),
        robots,
        homepage,
    })
}

fn robots_allows(robots: &str, path: &str) -> bool {
    let mut applies = false;
    let mut best: Option<(usize, bool)> = None;

    for raw_line in robots.lines() {
        let line = raw_line.split('#').next().unwrap_or("").trim();
        if line.is_empty() {
            continue;
        }
        let Some((name, value)) = line.split_once(':') else {
            continue;
        };
        let directive = name.trim().to_ascii_lowercase();
        let value = value.trim();

        if directive == "user-agent" {
            applies = value == "*" || value.to_ascii_lowercase().contains("openmusic");
            continue;
        }
        if !applies || (directive != "allow" && directive != "disallow") || value.is_empty() {
            continue;
        }

        if path.starts_with(value) {
            let rule = (value.len(), directive == "allow");
            if best.map(|previous| rule.0 >= previous.0).unwrap_or(true) {
                best = Some(rule);
            }
        }
    }

    best.map(|(_, allowed)| allowed).unwrap_or(true)
}

fn find_search_form(html: &str, base: &Url, allowed_host: &str, query: &str) -> Option<(Url, Method, Vec<(String, String)>)> {
    let document = Html::parse_document(html);
    let form_selector = Selector::parse("form").ok()?;
    let input_selector = Selector::parse("input").ok()?;
    let mut best: Option<(i32, Url, Method, Vec<(String, String)>)> = None;

    for form in document.select(&form_selector) {
        let form_hint = format!(
            "{} {} {}",
            form.value().attr("class").unwrap_or(""),
            form.value().attr("id").unwrap_or(""),
            form.value().attr("action").unwrap_or("")
        ).to_ascii_lowercase();

        let inputs: Vec<_> = form.select(&input_selector).collect();
        let mut query_input: Option<(&scraper::element_ref::ElementRef<'_>, i32)> = None;

        for input in &inputs {
            let name = input.value().attr("name").unwrap_or("").trim();
            let input_type = input.value().attr("type").unwrap_or("text").to_ascii_lowercase();
            if name.is_empty()
                || ["hidden", "submit", "button", "checkbox", "radio", "password", "email", "file"]
                    .contains(&input_type.as_str())
            {
                continue;
            }

            let hint = format!(
                "{} {} {} {}",
                name,
                input.value().attr("placeholder").unwrap_or(""),
                input.value().attr("aria-label").unwrap_or(""),
                input.value().attr("class").unwrap_or("")
            ).to_ascii_lowercase();

            let mut score = if input_type == "search" { 12 } else { 2 };
            if ["search", "query", "song", "track", "music"].iter().any(|word| hint.contains(word)) {
                score += 7;
            }
            if name.eq_ignore_ascii_case("q") || name.eq_ignore_ascii_case("s") {
                score += 5;
            }
            if score > query_input.map(|(_, current)| current).unwrap_or(0) {
                query_input = Some((input, score));
            }
        }

        let Some((query_input, mut score)) = query_input else {
            continue;
        };
        if score <= 2 && !form_hint.contains("search") {
            continue;
        }
        if form_hint.contains("search") {
            score += 2;
        }

        let action = form.value().attr("action").unwrap_or(base.as_str());
        let Ok(target) = base.join(action) else { continue; };
        let target_host = target.host_str().unwrap_or_default();
        if !host_matches(target_host, allowed_host) || !matches!(target.scheme(), "http" | "https") {
            continue;
        }

        let method = match form.value().attr("method").unwrap_or("get").to_ascii_lowercase().as_str() {
            "get" => Method::GET,
            "post" => Method::POST,
            _ => continue,
        };

        let mut params: Vec<(String, String)> = Vec::new();
        for input in &inputs {
            let name = input.value().attr("name").unwrap_or("");
            let kind = input.value().attr("type").unwrap_or("text").to_ascii_lowercase();
            if !name.is_empty() && kind == "hidden" {
                params.push((name.to_string(), input.value().attr("value").unwrap_or("").to_string()));
            }
        }
        params.push((
            query_input.value().attr("name").unwrap_or("q").to_string(),
            query.to_string(),
        ));

        let candidate = (score, target, method, params);
        if best.as_ref().map(|value| score > value.0).unwrap_or(true) {
            best = Some(candidate);
        }
    }

    best.map(|(_, url, method, params)| (url, method, params))
}

async fn fetch_search_page(
    client: &Client,
    url: Url,
    method: Method,
    params: &[(String, String)],
    site: CatalogSite,
) -> Result<(String, String), String> {
    let request = if method == Method::POST {
        client.post(url).form(params)
    } else {
        client.get(url).query(params)
    }
    .header("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
    .header("Accept-Language", "ru,en;q=0.8")
    .header("Upgrade-Insecure-Requests", "1");

    let response = request
        .send()
        .await
        .map_err(|error| format!("Поиск не выполнился: {error}"))?;

    if !response.status().is_success() {
        return Err(format!("Страница поиска ответила HTTP {}.", response.status()));
    }
    let page_url = response.url().clone();
    if !host_matches(page_url.host_str().unwrap_or_default(), site.host) {
        return Err("Поиск перенаправил на другой домен.".to_string());
    }

    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !content_type.is_empty()
        && !content_type.contains("text/html")
        && !content_type.contains("application/xhtml+xml")
    {
        return Err("Результат поиска не является HTML.".to_string());
    }

    let html = read_bounded(response, MAX_HTML_BYTES).await?;
    if html.trim().is_empty() {
        return Err("Поиск вернул пустую страницу.".to_string());
    }
    Ok((page_url.to_string(), html))
}

#[tauri::command]
pub async fn search_catalog(source_id: String, query: String) -> Result<CatalogSearchPayload, String> {
    let query = query.trim();
    if query.chars().count() < 2 || query.chars().count() > 120 {
        return Err("Поисковый запрос должен содержать от 2 до 120 символов.".to_string());
    }

    let site = SITES
        .iter()
        .find(|site| site.id == source_id)
        .copied()
        .ok_or_else(|| "Неизвестный каталог.".to_string())?;

    let client = build_client(site)?;

    // A blocked or broken robots.txt must not take the whole source down: no
    // robots file means no rules, and the search still gets a chance.
    let robots = fetch_robots(&client, site).await.unwrap_or_default();

    // 1) Direct search URLs first: no form scraping, no guessing of parameter names.
    let encoded = query
        .bytes()
        .map(|byte| match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (byte as char).to_string(),
            _ => format!("%{:02X}", byte),
        })
        .collect::<String>();

    let started = Instant::now();
    let mut best: Option<(usize, CatalogSearchPayload)> = None;
    let deadline = started + Duration::from_secs(14);
    for path in search_paths(&site.id) {
        if Instant::now() > deadline {
            break;
        }
        let Ok(candidate) = Url::parse(&format!("{}{}", site.origin, path.replace("{q}", &encoded))) else {
            continue;
        };
        if !robots_allows(&robots, candidate.path()) {
            continue;
        }
        let Ok((page_url, html)) = fetch_search_page(&client, candidate, Method::GET, &[], site).await else {
            continue;
        };
        if html.len() < 400 {
            continue;
        }
        let score = search_page_score(&html);
        if score >= 3 {
            return Ok(CatalogSearchPayload { source_id, page_url, html });
        }
        if best.as_ref().map(|(previous, _)| score > *previous).unwrap_or(true) {
            best = Some((score, CatalogSearchPayload { source_id: source_id.clone(), page_url, html }));
        }
    }
    if let Some((_, payload)) = best {
        return Ok(payload);
    }

    // 2) Fall back to discovering the site's own search form — but a source that
    //    already burned its budget must not make the whole sweep wait for it.
    if started.elapsed() > Duration::from_secs(16) {
        return Err("Источник не ответил вовремя.".to_string());
    }
    let cached_preflight = {
        let mut cache_guard = cache()
            .lock()
            .map_err(|_| "Кэш каталога временно недоступен.".to_string())?;
        if let Some(cached) = cache_guard.get(site.id) {
            if cached.expires_at > Instant::now() {
                Some(cached.clone())
            } else {
                cache_guard.remove(site.id);
                None
            }
        } else {
            None
        }
    };

    let preflight = match cached_preflight {
        Some(value) => value,
        None => {
            let value = fetch_preflight(&client, site).await?;
            let mut cache_guard = cache()
                .lock()
                .map_err(|_| "Кэш каталога временно недоступен.".to_string())?;
            cache_guard.insert(site.id.to_string(), value.clone());
            value
        }
    };

    let base = Url::parse(site.origin).map_err(|error| format!("Некорректный адрес источника: {error}"))?;
    let (search_url, method, params) = find_search_form(&preflight.homepage, &base, site.host, query)
        .ok_or_else(|| "На главной странице не найдена публичная форма поиска.".to_string())?;

    if !robots_allows(&preflight.robots, search_url.path()) {
        return Err("Поиск по этому адресу запрещён правилами robots.txt.".to_string());
    }

    let (page_url, html) = fetch_search_page(&client, search_url, method, &params, site).await?;

    Ok(CatalogSearchPayload {
        source_id,
        page_url,
        html,
    })
}


#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogPagePayload {
    page_url: String,
    html: String,
}

/// Read one catalogue page (a track page, not a search page) so the client can
/// pull the audio file that the search results only link to.
#[tauri::command]
pub async fn fetch_catalog_page(url: String) -> Result<CatalogPagePayload, String> {
    let parsed = Url::parse(url.trim()).map_err(|error| format!("Некорректная ссылка: {error}"))?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err("Разрешены только http/https ссылки.".to_string());
    }
    let host = parsed.host_str().unwrap_or_default().to_string();
    let site = SITES
        .iter()
        .find(|site| host_matches(&host, site.host))
        .copied()
        .ok_or_else(|| "Этот хост не входит в список источников.".to_string())?;

    let client = Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36")
        .timeout(Duration::from_secs(12))
        .redirect(Policy::custom(move |attempt| {
            if attempt.previous().len() >= 4 {
                return attempt.stop();
            }
            match attempt.url().host_str() {
                Some(candidate) if host_matches(candidate, site.host) => attempt.follow(),
                _ => attempt.stop(),
            }
        }))
        .build()
        .map_err(|error| format!("Не удалось создать HTTP-клиент: {error}"))?;

    // Only robots.txt is needed here; a broken homepage must not block a page read.
    let robots = fetch_robots(&client, site).await.unwrap_or_default();
    if !robots_allows(&robots, parsed.path()) {
        return Err("Страница запрещена правилами robots.txt этого сайта.".to_string());
    }

    let response = client
        .get(parsed.clone())
        .header("Accept", "text/html,application/xhtml+xml")
        .header("Accept-Language", "ru,en;q=0.8")
        .send()
        .await
        .map_err(|error| format!("Сайт недоступен: {error}"))?;

    if !response.status().is_success() {
        return Err(format!("Сайт ответил HTTP {}.", response.status()));
    }
    let page_url = response.url().clone();
    if !host_matches(page_url.host_str().unwrap_or_default(), site.host) {
        return Err("Редирект на другой домен заблокирован.".to_string());
    }
    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !content_type.is_empty()
        && !content_type.contains("text/html")
        && !content_type.contains("application/xhtml+xml")
    {
        return Err("Страница не является HTML.".to_string());
    }

    let html = read_bounded(response, 2_500_000).await?;
    if html.trim().is_empty() {
        return Err("Сайт вернул пустую страницу.".to_string());
    }

    Ok(CatalogPagePayload { page_url: page_url.to_string(), html })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogProbePayload {
    /// "media" — the URL answered with audio (or redirected to it outside the
    /// allowlist), "json" — a player API answered, "html" — another page.
    kind: String,
    url: String,
    content_type: String,
    media_url: Option<String>,
    body: String,
}

fn same_site(actual: &str, expected: &str) -> bool {
    host_matches(actual, expected)
}

/// Look at what a catalogue URL really returns.
///
/// Track pages on these templates usually hand the file over through a second
/// request — `/download/123`, `/play/123`, a player API that answers JSON, or a
/// redirect to a CDN. This command inspects such a URL without downloading the
/// media: an audio response is reported as `media` (the client probes it), JSON
/// is returned so the client can pull the URL out of it, and HTML is returned for
/// one more level of parsing.
#[tauri::command]
pub async fn probe_catalog_media(url: String) -> Result<CatalogProbePayload, String> {
    let parsed = Url::parse(url.trim()).map_err(|error| format!("Некорректная ссылка: {error}"))?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err("Разрешены только http/https ссылки.".to_string());
    }
    let host = parsed.host_str().unwrap_or_default().to_string();
    let site = SITES
        .iter()
        .find(|site| host_matches(&host, site.host))
        .copied()
        .ok_or_else(|| "Этот хост не входит в список источников.".to_string())?;

    let client = Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36")
        .timeout(Duration::from_secs(9))
        .redirect(Policy::custom(move |attempt| {
            if attempt.previous().len() >= 5 {
                return attempt.stop();
            }
            match attempt.url().host_str() {
                Some(candidate) if same_site(candidate, site.host) => attempt.follow(),
                _ => attempt.stop(),
            }
        }))
        .build()
        .map_err(|error| format!("Не удалось создать HTTP-клиент: {error}"))?;

    let response = client
        .get(parsed.clone())
        .header("Accept", "*/*")
        .header("Range", "bytes=0-0")
        .header("Referer", format!("{}/", site.origin))
        .send()
        .await
        .map_err(|error| format!("Источник недоступен: {error}"))?;

    let status = response.status();
    let final_url = response.url().to_string();
    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("")
        .to_ascii_lowercase();

    // A redirect that leaves the catalogue is a CDN: report the target, never
    // download it here.
    if status.is_redirection() {
        if let Some(location) = response.headers().get(reqwest::header::LOCATION) {
            if let Ok(value) = location.to_str() {
                if let Ok(target) = response.url().join(value) {
                    if matches!(target.scheme(), "http" | "https") {
                        return Ok(CatalogProbePayload {
                            kind: "media".to_string(),
                            url: final_url,
                            content_type,
                            media_url: Some(target.to_string()),
                            body: String::new(),
                        });
                    }
                }
            }
        }
        return Err(format!("Источник ответил редиректом {status}."));
    }

    if !status.is_success() {
        return Err(format!("Источник ответил HTTP {status}."));
    }

    let looks_media = content_type.starts_with("audio/")
        || content_type.starts_with("video/")
        || content_type.contains("application/octet-stream")
        || content_type.contains("mpegurl");

    if looks_media {
        return Ok(CatalogProbePayload {
            kind: "media".to_string(),
            url: final_url.clone(),
            content_type,
            media_url: Some(final_url),
            body: String::new(),
        });
    }

    let limit = if content_type.contains("json") { 300_000 } else { 2_500_000 };
    let body = read_bounded(response, limit).await?;

    Ok(CatalogProbePayload {
        kind: if content_type.contains("json") { "json".to_string() } else { "html".to_string() },
        url: final_url,
        content_type,
        media_url: None,
        body,
    })
}

#[tauri::command]
pub async fn search_ccmixter(query: String) -> Result<String, String> {
    let query = query.trim();
    if query.chars().count() < 2 || query.chars().count() > 120 {
        return Err("Поисковый запрос должен содержать от 2 до 120 символов.".to_string());
    }

    let client = Client::builder()
        .user_agent("OpenMusic/0.1 (+https://github.com/zmlsaggg/Openmusic)")
        .timeout(Duration::from_secs(7))
        .redirect(Policy::custom(|attempt| {
            if attempt.previous().len() >= 3 {
                return attempt.stop();
            }
            if attempt.url().host_str().map(|host| host_matches(host, "ccmixter.org")).unwrap_or(false) {
                attempt.follow()
            } else {
                attempt.stop()
            }
        }))
        .build()
        .map_err(|error| format!("Не удалось создать HTTP-клиент ccMixter: {error}"))?;

    let mut url = Url::parse("https://ccmixter.org/api/query")
        .map_err(|error| format!("Некорректный адрес ccMixter: {error}"))?;
    url.query_pairs_mut()
        .append_pair("f", "json")
        .append_pair("search", query)
        .append_pair("search_type", "all")
        .append_pair("lic", "by")
        .append_pair("limit", "12");

    let response = client
        .get(url)
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|error| format!("ccMixter недоступен: {error}"))?;

    if !response.status().is_success() {
        return Err(format!("ccMixter ответил HTTP {}.", response.status()));
    }
    if !host_matches(response.url().host_str().unwrap_or_default(), "ccmixter.org") {
        return Err("ccMixter перенаправил на другой домен.".to_string());
    }

    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !content_type.is_empty() && !content_type.contains("json") {
        return Err("ccMixter вернул неожиданный формат вместо JSON.".to_string());
    }

    // The JSON API exposes the actual CC-BY audio file of each upload; the RSS
    // feed only carried upload pages that cannot be embedded.
    let payload = read_bounded(response, 1_000_000).await?;
    if payload.trim().is_empty() {
        return Err("ccMixter вернул пустой ответ.".to_string());
    }
    Ok(payload)
}
