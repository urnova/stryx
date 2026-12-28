use std::collections::HashSet;
use std::sync::OnceLock;

static BASIC_DOMAINS: OnceLock<HashSet<&'static str>> = OnceLock::new();
static BALANCED_DOMAINS: OnceLock<HashSet<&'static str>> = OnceLock::new();
static STRICT_EXTRA_DOMAINS: OnceLock<HashSet<&'static str>> = OnceLock::new();

fn basic_domains() -> &'static HashSet<&'static str> {
    BASIC_DOMAINS.get_or_init(|| {
        [
            "doubleclick.net",
            "googlesyndication.com",
            "googleadservices.com",
            "pagead2.googlesyndication.com",
            "adservice.google.com",
            "ads.google.com",
            "popads.net",
            "popcash.net",
            "propellerads.com",
            "exoclick.com",
            "trafficjunky.net",
            "juicyads.com",
            "clickadu.com",
            "hilltopads.net",
            "adsterra.com",
            "a-ads.com",
            "taboola.com",
            "outbrain.com",
            "mgid.com",
            "revcontent.com",
            "zergnet.com",
            "criteo.com",
            "criteo.net",
            "adnxs.com",
            "amazon-adsystem.com",
            "pubmatic.com",
            "rubiconproject.com",
            "openx.net",
            "adform.net",
            "media.net",
        ]
        .into_iter()
        .collect()
    })
}

fn balanced_domains() -> &'static HashSet<&'static str> {
    BALANCED_DOMAINS.get_or_init(|| {
        [
            "googletagservices.com",
            "googletagmanager.com",
            "google-analytics.com",
            "scorecardresearch.com",
            "hotjar.com",
            "moatads.com",
            "quantserve.com",
            "adsrvr.org",
            "advertising.com",
            "adroll.com",
            "bidswitch.net",
            "casalemedia.com",
            "smartadserver.com",
            "yieldmo.com",
            "sharethrough.com",
            "triplelift.com",
            "teads.tv",
            "indexww.com",
            "lijit.com",
            "sovrn.com",
            "carbonads.net",
            "buysellads.com",
            "serving-sys.com",
            "flashtalking.com",
            "innovid.com",
            "zemanta.com",
            "chartbeat.com",
            "omtrdc.net",
            "demdex.net",
            "2o7.net",
            "bluekai.com",
            "krxd.net",
            "rlcdn.com",
            "lotame.com",
            "crwdcntrl.net",
            "tapad.com",
            "liveramp.com",
            "exelator.com",
            "agkn.com",
            "adsymptotic.com",
            "eyeota.net",
            "adtech.de",
            "turn.com",
            "contextweb.com",
            "pulsepoint.com",
            "conversantmedia.com",
            "mathtag.com",
            "mediamath.com",
            "spotxchange.com",
            "tremorhub.com",
            "springserve.com",
            "adcolony.com",
            "unityads.unity3d.com",
            "applovin.com",
            "chartboost.com",
            "inmobi.com",
            "vungle.com",
            "ironsrc.com",
            "mopub.com",
            "flurry.com",
            "bat.bing.com",
            "clarity.ms",
            "analytics.tiktok.com",
            "ads-twitter.com",
            "analytics.twitter.com",
            "ads.linkedin.com",
            "px.ads.linkedin.com",
            "ads.pinterest.com",
            "ct.pinterest.com",
            "ads.reddit.com",
            "events.redditmedia.com",
            "skimresources.com",
            "viglink.com",
            "awin1.com",
            "anrdoezrs.net",
            "jdoqocy.com",
            "tkqlhce.com",
            "dpbolvw.net",
            "kqzyfj.com",
        ]
        .into_iter()
        .collect()
    })
}

fn strict_extra_domains() -> &'static HashSet<&'static str> {
    STRICT_EXTRA_DOMAINS.get_or_init(|| {
        [
            "connect.facebook.net",
            "pixel.facebook.com",
            "newrelic.com",
            "nr-data.net",
            "mixpanel.com",
            "segment.io",
            "segment.com",
            "amplitude.com",
            "branch.io",
            "appsflyer.com",
            "adjust.com",
            "sentry.io",
            "bugsnag.com",
            "mouseflow.com",
            "fullstory.com",
            "luckyorange.com",
            "crazyegg.com",
            "inspectlet.com",
            "optimizely.com",
            "kissmetrics.com",
            "heapanalytics.com",
            "statcounter.com",
            "histats.com",
            "clicktale.net",
            "onesignal.com",
            "pushengage.com",
            "webengage.com",
            "intercom.io",
            "drift.com",
        ]
        .into_iter()
        .collect()
    })
}

pub fn normalize_level(level: &str) -> &'static str {
    match level.to_ascii_lowercase().as_str() {
        "off" | "disabled" => "off",
        "basic" | "basique" => "basic",
        "strict" => "strict",
        _ => "balanced",
    }
}

pub fn should_block_with_level(
    request_url: &str,
    page_domain: &str,
    level: &str,
    whitelist: &[String],
) -> bool {
    let lv = normalize_level(level);
    if lv == "off" {
        return false;
    }
    // Fast skip for non-network URLs before any URL parsing or allocation
    if !(request_url.starts_with("https://") || request_url.starts_with("http://")) {
        return false;
    }
    if whitelist
        .iter()
        .any(|w| w.eq_ignore_ascii_case(page_domain) && !page_domain.is_empty())
    {
        return false;
    }
    // Extract host without full url::Url allocation when possible
    let after_scheme = request_url
        .strip_prefix("https://")
        .or_else(|| request_url.strip_prefix("http://"))
        .unwrap_or(request_url);
    let authority = after_scheme
        .split(['/', '?', '#'])
        .next()
        .unwrap_or("");
    let host_raw = authority
        .rsplit('@')
        .next()
        .unwrap_or(authority)
        .split(':')
        .next()
        .unwrap_or("");
    if host_raw.is_empty() {
        return false;
    }
    let host = host_raw.to_ascii_lowercase();
    if host == "stryx.localhost" || host == "localhost" || host == "127.0.0.1" {
        return false;
    }
    if !page_domain.is_empty()
        && (host == page_domain || (host.len() > page_domain.len() && host.ends_with(page_domain) && host.as_bytes()[host.len() - page_domain.len() - 1] == b'.'))
    {
        return false;
    }

    let basic = basic_domains();
    let balanced = balanced_domains();
    let strict = strict_extra_domains();

    let mut current = host.as_str();
    loop {
        if basic.contains(current) {
            return true;
        }
        if (lv == "balanced" || lv == "strict") && balanced.contains(current) {
            return true;
        }
        if lv == "strict" && strict.contains(current) {
            return true;
        }
        match current.find('.') {
            Some(pos) => current = &current[pos + 1..],
            None => return false,
        }
    }
}

#[allow(dead_code)]
pub fn should_block(request_url: &str, page_domain: &str, enabled: bool, whitelist: &[String]) -> bool {
    let level = if enabled { "balanced" } else { "off" };
    should_block_with_level(request_url, page_domain, level, whitelist)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_known_ad_domains_and_subdomains() {
        assert!(should_block("https://tpc.googlesyndication.com/ad.js", "example.com", true, &[]));
        assert!(should_block("https://doubleclick.net/pixel", "example.com", true, &[]));
        assert!(!should_block("https://github.com/urnova/stryx", "github.com", true, &[]));
    }

    #[test]
    fn respects_whitelist_and_disabled() {
        let wl = vec!["example.com".to_string()];
        assert!(!should_block("https://doubleclick.net/pixel", "example.com", true, &wl));
        assert!(!should_block("https://doubleclick.net/pixel", "news.com", false, &[]));
    }

    #[test]
    fn respects_tracker_levels() {
        assert!(should_block_with_level("https://doubleclick.net/a", "news.com", "basic", &[]));
        assert!(!should_block_with_level("https://google-analytics.com/g", "news.com", "basic", &[]));
        assert!(should_block_with_level("https://google-analytics.com/g", "news.com", "balanced", &[]));
        assert!(!should_block_with_level("https://connect.facebook.net/sdk.js", "news.com", "balanced", &[]));
        assert!(should_block_with_level("https://connect.facebook.net/sdk.js", "news.com", "strict", &[]));
        assert!(!should_block_with_level("https://doubleclick.net/a", "news.com", "off", &[]));
    }
}
