use reqwest::{redirect::Policy, Client};
use std::time::Duration;

const MAX_HTML_BYTES: usize = 2_500_000;

/// Read the public YouTube search results page.
///
/// Keyless full-track search: the app only needs a **video id**, and playback is
/// the official `youtube-nocookie.com` embed, exactly like the key-based path.
/// Nothing is downloaded or decoded here — the page HTML goes back to the client,
/// which parses ids and titles out of it.
#[tauri::command]
pub async fn search_youtube_html(query: String) -> Result<String, String> {
    let query = query.trim();
    if query.chars().count() < 2 || query.chars().count() > 120 {
        return Err("Поисковый запрос должен содержать от 2 до 120 символов.".to_string());
    }

    let client = Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36")
        .timeout(Duration::from_secs(9))
        .redirect(Policy::custom(|attempt| {
            if attempt.previous().len() >= 4 {
                return attempt.stop();
            }
            match attempt.url().host_str() {
                Some(host) if host.ends_with("youtube.com") || host.ends_with("google.com") => {
                    attempt.follow()
                }
                _ => attempt.stop(),
            }
        }))
        .build()
        .map_err(|error| format!("Не удалось создать HTTP-клиент: {error}"))?;

    let mut url = reqwest::Url::parse("https://www.youtube.com/results")
        .map_err(|error| format!("Некорректный адрес YouTube: {error}"))?;
    url.query_pairs_mut()
        .append_pair("search_query", query)
        .append_pair("hl", "en")
        .append_pair("gl", "US");

    let response = client
        .get(url)
        .header("Accept", "text/html,application/xhtml+xml")
        .header("Accept-Language", "en-US,en;q=0.9")
        .send()
        .await
        .map_err(|error| format!("YouTube недоступен: {error}"))?;

    if !response.status().is_success() {
        return Err(format!("YouTube ответил HTTP {}.", response.status()));
    }

    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !content_type.is_empty() && !content_type.contains("text/html") {
        return Err("YouTube вернул не HTML.".to_string());
    }

    if let Some(length) = response.content_length() {
        if length > MAX_HTML_BYTES as u64 {
            return Err("Страница поиска YouTube слишком большая.".to_string());
        }
    }

    let bytes = response
        .bytes()
        .await
        .map_err(|error| format!("Не удалось прочитать ответ YouTube: {error}"))?;
    if bytes.len() > MAX_HTML_BYTES {
        return Err("Страница поиска YouTube слишком большая.".to_string());
    }

    Ok(String::from_utf8_lossy(&bytes).into_owned())
}
