//! Leitura de feeds RSS e Atom e dos endereços públicos consultados pelos cartões da internet.
//!
//! O leitor só procura as marcas conhecidas no texto. Não resolve entidades externas nem DTDs.

use crate::gadgets_hub::{sanitize_plain_text, validate_safe_shortcut_url};
use tokibi_contracts::gadgets_hub::GadgetsWebArticleV1;

/// Artigos guardados por feed.
const MAX_ITEMS: usize = 20;

/// Separa um endereço `https` público em servidor e caminho.
///
/// # Retorno
/// `None` para outros protocolos, portas, credenciais, endereços IP e nomes de rede local.
#[must_use]
pub fn public_https_url(raw: &str) -> Option<(String, String)> {
    let url = raw.trim();
    if url.len() > 260 || !url.is_ascii() || url.chars().any(|ch| ch.is_whitespace() || ch.is_control()) {
        return None;
    }
    let rest = url.get(..8).filter(|scheme| scheme.eq_ignore_ascii_case("https://")).map(|_| &url[8..])?;
    let cut = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    let host = rest[..cut].to_ascii_lowercase();
    let labels: Vec<&str> = host.split('.').collect();
    let named = labels.len() >= 2
        && labels.iter().all(|label| {
            !label.is_empty() && label.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
        });
    // O último rótulo sem letras indica um IP. Os outros nomes são de redes internas.
    let last = *labels.last()?;
    if !named
        || !last.bytes().any(|b| b.is_ascii_alphabetic())
        || matches!(last, "local" | "localhost" | "internal" | "lan" | "home" | "arpa" | "test")
    {
        return None;
    }
    let path = rest[cut..].split('#').next().unwrap_or("");
    Some((host, if path.starts_with('/') { path.to_owned() } else { format!("/{path}") }))
}

/// Maior número de feeds oferecidos de um site.
const MAX_FOUND: usize = 8;

/// Valor do atributo `name` de uma marca HTML, com ou sem aspas.
fn html_attribute(tag: &str, name: &str) -> Option<String> {
    let lower = tag.to_ascii_lowercase();
    let mut from = 0;
    while let Some(at) = lower[from..].find(name).map(|at| from + at) {
        from = at + name.len();
        // `data-type` e um endereço que contém o nome não são o atributo.
        if !lower[..at].ends_with(|ch: char| ch.is_ascii_whitespace() || matches!(ch, '"' | '\'')) {
            continue;
        }
        let Some(value) = tag[from..].trim_start().strip_prefix('=').map(str::trim_start) else {
            continue;
        };
        let text = match value.chars().next() {
            Some(quote @ ('"' | '\'')) => value[1..].split(quote).next(),
            _ => value.split(|ch: char| ch.is_ascii_whitespace() || ch == '>').next(),
        };
        return text.map(|text| unescape(text).trim().to_owned());
    }
    None
}

/// Endereço completo de `link`, escrito em uma página de `https://host/path`.
fn absolute_url(host: &str, path: &str, link: &str) -> Option<String> {
    let folder = path.split('?').next().unwrap_or("/").rsplit_once('/').map_or("", |(folder, _)| folder);
    let url = if link.get(..7).is_some_and(|start| start.eq_ignore_ascii_case("http://")) {
        // Os sites de notícias atendem o mesmo endereço com `https`, o único aceito pelo cartão.
        format!("https://{}", &link[7..])
    } else if link.contains("://") {
        link.to_owned()
    } else if let Some(rest) = link.strip_prefix("//") {
        format!("https://{rest}")
    } else if link.starts_with('/') {
        format!("https://{host}{link}")
    } else {
        format!("https://{host}{folder}/{link}")
    };
    public_https_url(&url).map(|_| url)
}

/// Feeds que uma página anuncia nas marcas `<link rel="alternate">`.
///
/// # Parâmetros
/// - `html`: página recebida (entrada).
/// - `host`, `path`: de onde ela veio, para completar endereços relativos (entrada).
///
/// # Retorno
/// Título e endereço de cada feed, com os de comentários no fim.
#[must_use]
pub fn page_feeds(html: &str, host: &str, path: &str) -> Vec<(String, String)> {
    // As letras ASCII minúsculas ocupam o mesmo espaço, então as posições valem para o texto original.
    let lower = html.to_ascii_lowercase();
    let mut found: Vec<(String, String)> = Vec::new();
    let mut from = 0;
    while let Some(at) = lower[from..].find("<link").map(|at| from + at + 5) {
        let end = lower[at..].find('>').map_or(lower.len(), |end| at + end);
        let tag = &html[at..end];
        from = end;
        let kind = html_attribute(tag, "type").unwrap_or_default().to_ascii_lowercase();
        let alternate = html_attribute(tag, "rel").is_some_and(|rel| rel.to_ascii_lowercase().split_whitespace().any(|rel| rel == "alternate"));
        if !alternate || !matches!(kind.as_str(), "application/rss+xml" | "application/atom+xml") {
            continue;
        }
        let Some(url) = html_attribute(tag, "href").filter(|href| !href.is_empty()).and_then(|href| absolute_url(host, path, &href)) else {
            continue;
        };
        if !found.iter().any(|(_, known)| *known == url) {
            found.push((plain(&html_attribute(tag, "title").unwrap_or_default(), 60), url));
        }
    }
    let comments = |item: &(String, String)| ["coment", "comment"].iter().any(|word| item.0.to_lowercase().contains(word) || item.1.contains(word));
    found.sort_by_key(comments);
    found.truncate(MAX_FOUND);
    found
}

/// Conteúdo do primeiro elemento `name` de `xml`, sem o prefixo de namespace.
fn element<'a>(xml: &'a str, name: &str) -> Option<&'a str> {
    let (_, body, _) = next_element(xml, name)?;
    Some(body)
}

/// Encontra o próximo elemento `name` e devolve seus atributos, o conteúdo e o texto que vem depois.
fn next_element<'a>(xml: &'a str, name: &str) -> Option<(&'a str, &'a str, &'a str)> {
    let mut from = 0;
    while let Some(at) = xml[from..].find('<').map(|at| from + at) {
        let tag = &xml[at + 1..];
        // Um trecho CDATA pode trazer marcas que não são do feed.
        if tag.starts_with("![CDATA[") {
            from = at + tag.find("]]>")? + 4;
            continue;
        }
        let end = tag.find(|ch: char| ch.is_whitespace() || ch == '>' || ch == '/').unwrap_or(tag.len());
        if !tag[..end].eq_ignore_ascii_case(name) {
            from = at + 1;
            continue;
        }
        let close = tag.find('>')?;
        let attrs = &tag[end..close];
        let after = &tag[close + 1..];
        if attrs.ends_with('/') {
            return Some((attrs, "", after));
        }
        let stop = find_close(after, name)?;
        let rest = after[stop..].find('>').map_or("", |gt| &after[stop + gt + 1..]);
        return Some((attrs, &after[..stop], rest));
    }
    None
}

/// Posição de `</name` em `text`, ignorando trechos CDATA.
fn find_close(text: &str, name: &str) -> Option<usize> {
    let mut from = 0;
    while let Some(at) = text[from..].find('<').map(|at| from + at) {
        let tag = &text[at + 1..];
        if tag.starts_with("![CDATA[") {
            from = at + tag.find("]]>")? + 4;
        } else if tag.strip_prefix('/').and_then(|t| t.get(..name.len())).is_some_and(|t| t.eq_ignore_ascii_case(name)) {
            return Some(at);
        } else {
            from = at + 1;
        }
    }
    None
}

/// Valor do atributo `name` em `attrs`.
fn attribute<'a>(attrs: &'a str, name: &str) -> Option<&'a str> {
    let at = attrs.find(&format!("{name}="))?;
    if !attrs[..at].ends_with(|ch: char| ch.is_whitespace()) {
        return None;
    }
    let value = &attrs[at + name.len() + 1..];
    let quote = value.chars().next().filter(|ch| matches!(ch, '"' | '\''))?;
    value[1..].split(quote).next()
}

/// Troca as entidades mais comuns por texto.
fn unescape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = rest.find('&') {
        out.push_str(&rest[..at]);
        rest = &rest[at..];
        let known = rest.char_indices().take(12).find(|(_, ch)| *ch == ';').and_then(|(end, _)| {
            let name = &rest[1..end];
            let ch = match name {
                "amp" => '&',
                "lt" => '<',
                "gt" => '>',
                "quot" => '"',
                "apos" => '\'',
                "nbsp" => ' ',
                _ => {
                    let code = name.strip_prefix('#')?;
                    let value = code
                        .strip_prefix(['x', 'X'])
                        .map_or_else(|| code.parse().ok(), |hex| u32::from_str_radix(hex, 16).ok())?;
                    char::from_u32(value)?
                }
            };
            Some((ch, end + 1))
        });
        let (ch, used) = known.unwrap_or(('&', 1));
        out.push(ch);
        rest = &rest[used..];
    }
    out.push_str(rest);
    out
}

/// Texto simples de um elemento: resolve CDATA e entidades e remove marcas HTML.
fn plain(raw: &str, max: usize) -> String {
    let mut text = String::new();
    let mut rest = raw;
    while let Some(at) = rest.find("<![CDATA[") {
        text.push_str(&unescape(&rest[..at]));
        let body = &rest[at + 9..];
        let end = body.find("]]>").unwrap_or(body.len());
        text.push_str(&body[..end]);
        rest = body.get(end + 3..).unwrap_or("");
    }
    text.push_str(&unescape(rest));
    let mut clean = String::with_capacity(text.len());
    let mut inside = false;
    for (at, ch) in text.char_indices() {
        // "a < b" é texto; só uma letra, barra ou exclamação depois do sinal abre uma marca.
        let opens = ch == '<' && text[at + 1..].starts_with(|next: char| next.is_ascii_alphabetic() || matches!(next, '/' | '!'));
        if opens {
            inside = true;
        } else if inside {
            inside = ch != '>';
        } else {
            clean.push(ch);
        }
    }
    // As publicações costumam trazer entidades HTML dentro do próprio texto.
    let words = unescape(&clean).split_whitespace().collect::<Vec<_>>().join(" ");
    sanitize_plain_text(&words, max)
}

/// Endereço que o PC pode abrir, ou texto vazio.
#[must_use]
pub fn openable_url(raw: &str) -> String {
    let url = raw.trim();
    if url.get(..8).is_some_and(|scheme| scheme.eq_ignore_ascii_case("https://")) {
        validate_safe_shortcut_url(url).unwrap_or_default()
    } else {
        String::new()
    }
}

/// Converte uma data ISO 8601 ou RFC 822 em segundos UNIX. Devolve `0` quando não reconhece o formato.
#[must_use]
pub fn feed_date(raw: &str) -> i64 {
    let text = raw.trim();
    let parts: Vec<&str> = text.split(|ch: char| ch.is_whitespace() || ch == ',' || ch == 'T').filter(|p| !p.is_empty()).collect();
    let iso = text.as_bytes().get(4) == Some(&b'-');
    let date = if iso {
        let mut numbers = parts.first().copied().unwrap_or("").split('-').map(|n| n.parse::<i64>().ok());
        (numbers.next().flatten(), numbers.next().flatten(), numbers.next().flatten())
    } else {
        // O dia da semana é opcional: "Tue, 23 Dec 2026 10:00:00 -0300".
        let first = parts.iter().position(|p| p.bytes().all(|b| b.is_ascii_digit())).unwrap_or(0);
        let month = parts.get(first + 1).and_then(|m| {
            ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
                .iter()
                .position(|name| m.get(..3).is_some_and(|m| m.eq_ignore_ascii_case(name)))
        });
        (
            parts.get(first + 2).and_then(|y| y.parse::<i64>().ok()).map(|y| if y < 100 { y + 2000 } else { y }),
            month.map(|m| m as i64 + 1),
            parts.get(first).and_then(|d| d.parse::<i64>().ok()),
        )
    };
    let (Some(year), Some(month @ 1..=12), Some(day @ 1..=31)) = date else {
        return 0;
    };
    if !(1970..=2200).contains(&year) {
        return 0;
    }
    let clock = parts.iter().find(|p| p.contains(':')).copied().unwrap_or("00:00");
    let digits: Vec<i64> = clock.split(':').map(|n| n.chars().take_while(char::is_ascii_digit).collect::<String>().parse().unwrap_or(0)).collect();
    let seconds = digits.first().unwrap_or(&0) * 3600 + digits.get(1).unwrap_or(&0) * 60 + digits.get(2).unwrap_or(&0);
    // O fuso vem junto da hora no ISO ("10:00:00-03:00") e separado no RFC 822 ("-0300").
    let zone = if iso { clock.find(['+', '-']).map(|at| &clock[at..]) } else { parts.last().copied().filter(|z| z.starts_with(['+', '-'])) };
    let offset = zone.map_or(0, |z| {
        let n: String = z.chars().filter(char::is_ascii_digit).collect();
        let part = |range: std::ops::Range<usize>| n.get(range).and_then(|v| v.parse::<i64>().ok()).unwrap_or(0);
        let value = part(0..2) * 3600 + part(2..4) * 60;
        if z.starts_with('-') { -value } else { value }
    });
    days_from_civil(year, month, day) * 86_400 + seconds - offset
}

/// Dias desde 1970-01-01 no calendário gregoriano.
fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let y = if month <= 2 { year - 1 } else { year };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * (month + if month > 2 { -3 } else { 9 }) + 2) / 5 + day - 1;
    era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719_468
}

/// Data `AAAA-MM-DD` de um instante UNIX, em UTC.
#[must_use]
pub fn civil_date(epoch: i64) -> String {
    let z = epoch.div_euclid(86_400) + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}")
}

/// Lê o título e os artigos de um feed RSS, RDF ou Atom.
///
/// # Retorno
/// `None` quando o texto não é um feed.
#[must_use]
pub fn parse_feed(xml: &str) -> Option<(String, Vec<GadgetsWebArticleV1>)> {
    let atom = next_element(xml, "feed").is_some() && next_element(xml, "entry").is_some();
    let tag = if atom { "entry" } else { "item" };
    if !atom && next_element(xml, "rss").is_none() && next_element(xml, "rdf:RDF").is_none() {
        return next_element(xml, "feed").map(|(_, body, _)| (element(body, "title").map_or_else(String::new, |t| plain(t, 48)), Vec::new()));
    }
    // O título do feed vem antes do primeiro artigo.
    let title = element(xml, "title").map_or_else(String::new, |t| plain(t, 48));
    let mut items = Vec::new();
    let mut rest = xml;
    while let Some((_, body, after)) = next_element(rest, tag) {
        rest = after;
        let name = element(body, "title").map_or_else(String::new, |t| plain(t, 160));
        if name.is_empty() {
            continue;
        }
        let link = if atom { atom_link(body) } else { element(body, "link").map(|l| plain(l, 260)).unwrap_or_default() };
        let date = ["pubDate", "published", "updated", "dc:date"].iter().find_map(|t| element(body, t)).map_or(0, |d| feed_date(&plain(d, 48)));
        items.push(GadgetsWebArticleV1 { title: name, url: openable_url(&link), epoch: date, ..GadgetsWebArticleV1::default() });
        if items.len() >= MAX_ITEMS {
            break;
        }
    }
    Some((title, items))
}

/// Endereço do artigo Atom: o link `alternate` ou o primeiro sem relação declarada.
fn atom_link(entry: &str) -> String {
    let mut rest = entry;
    while let Some((attrs, _, after)) = next_element(rest, "link") {
        if attribute(attrs, "rel").is_none_or(|rel| rel == "alternate") {
            return unescape(attribute(attrs, "href").unwrap_or(""));
        }
        rest = after;
    }
    String::new()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn acha_os_feeds_de_uma_pagina() {
        let html = r#"<html><head><LINK rel="alternate" type="application/rss+xml" title="Blog &raquo; Coment&aacute;rios" href="https://blog.dev/comments/feed/">
          <link rel='alternate' data-type="x" type='application/rss+xml' title='Blog &amp; Cia' href='/feed/?a=1&amp;b=2'>
          <link rel=alternate type=application/atom+xml href=atom.xml><link rel="stylesheet" href="/a.css">
          <link rel="alternate" type="application/json+oembed" href="https://blog.dev/x"><link rel="alternate" type="application/rss+xml" href="//192.168.0.1/x">
          <link rel="alternate" type="application/rss+xml" href="http://outro.dev/rss"><link rel="alternate" type="application/rss+xml" href="/feed/?a=1&amp;b=2">"#;
        let found = page_feeds(html, "blog.dev", "/pt/index.html?x=/y");
        let urls: Vec<&str> = found.iter().map(|(_, url)| url.as_str()).collect();
        assert_eq!(urls, ["https://blog.dev/feed/?a=1&b=2", "https://blog.dev/pt/atom.xml", "https://outro.dev/rss", "https://blog.dev/comments/feed/"]);
        assert_eq!(found[0].0, "Blog & Cia");
        assert!(page_feeds("<link rel=alternate type=application/rss+xml href=", "a.dev", "/").is_empty());
        assert!(page_feeds("é <link", "a.dev", "/").is_empty());
    }

    #[test]
    fn le_rss_com_cdata_entidades_e_fuso() {
        let xml = r#"<?xml version="1.0"?><rss version="2.0"><channel><title>Jornal &amp; Cia</title>
          <item><title><![CDATA[Preço <b>sobe</b> </title> 5 < 6 &#233; fato]]></title><link>https://exemplo.com/a?x=1&amp;y=2</link>
          <pubDate>Wed, 23 Dec 2026 10:00:00 -0300</pubDate></item>
          <item><title>Sem link seguro</title><link>http://exemplo.com/b</link></item><item><title></title></item></channel></rss>"#;
        let (title, items) = parse_feed(xml).unwrap();
        assert_eq!(title, "Jornal & Cia");
        assert_eq!(items.len(), 2);
        assert!(items[0].title.starts_with("Preço sobe"), "{}", items[0].title);
        assert!(items[0].title.contains("é fato"));
        assert_eq!(items[0].url, "https://exemplo.com/a?x=1&y=2");
        assert_eq!(items[0].epoch, 1_798_030_800);
        assert_eq!(items[1].url, "");
    }

    #[test]
    fn le_atom_e_escolhe_o_link_do_artigo() {
        let xml = r#"<feed xmlns="http://www.w3.org/2005/Atom"><title>Blog</title><link href="https://b.dev/"/>
          <entry><title type="html">Novo &lt;em&gt;post&lt;/em&gt;</title><link rel="self" href="https://b.dev/api/1"/>
          <link rel="alternate" href='https://b.dev/1'/><updated>2026-12-23T13:00:00Z</updated></entry></feed>"#;
        let (title, items) = parse_feed(xml).unwrap();
        assert_eq!((title.as_str(), items[0].title.as_str(), items[0].url.as_str()), ("Blog", "Novo post", "https://b.dev/1"));
        assert_eq!(items[0].epoch, 1_798_030_800);
        assert!(parse_feed("<html><title>Página</title></html>").is_none());
        // Textos cortados ou malformados não podem travar a leitura.
        for end in 0..xml.len() {
            if xml.is_char_boundary(end) {
                let _ = parse_feed(&xml[..end]);
            }
        }
    }

    #[test]
    fn datas_nos_dois_formatos() {
        assert_eq!(feed_date("2026-12-23T10:00:00-03:00"), 1_798_030_800);
        assert_eq!(feed_date("23 Dec 26 13:00 GMT"), 1_798_030_800);
        assert_eq!(feed_date("1970-01-02"), 86_400);
        assert_eq!(civil_date(1_798_030_800), "2026-12-23");
        assert_eq!(civil_date(951_782_400), "2000-02-29");
        assert_eq!(feed_date("ontem"), 0);
        assert_eq!(feed_date(""), 0);
    }

    #[test]
    fn so_aceita_enderecos_publicos() {
        assert_eq!(public_https_url("https://G1.globo.com/rss?x=1#topo"), Some(("g1.globo.com".into(), "/rss?x=1".into())));
        assert_eq!(public_https_url("https://site.com"), Some(("site.com".into(), "/".into())));
        for bad in ["http://site.com", "https://192.168.0.1/a", "https://localhost/", "https://nas.local/f", "https://a:b@site.com/",
            "https://site.com:8443/", "https://intranet/", "https://[::1]/", "ftp://site.com", "https://site .com", ""] {
            assert_eq!(public_https_url(bad), None, "{bad}");
        }
    }
}
