use std::collections::HashSet;
use std::sync::OnceLock;

static BLOCKED_DOMAINS: OnceLock<HashSet<&'static str>> = OnceLock::new();

fn domains() -> &'static HashSet<&'static str> {
    BLOCKED_DOMAINS.get_or_init(|| {
        [
            "doubleclick.net",
            "googlesyndication.com",
            "googleadservices.com",
            "googletagservices.com",
            "googletagmanager.com",
            "google-analytics.com",
            "pagead2.googlesyndication.com",
            "adservice.google.com",
            "ads.google.com",
            "adnxs.com",
            "criteo.com",
            "criteo.net",
            "taboola.com",
            "outbrain.com",
            "amazon-adsystem.com",
            "scorecardresearch.com",
            "hotjar.com",
            "popads.net",
            "popcash.net",
            "propellerads.com",
            "moatads.com",
            "pubmatic.com",
            "rubiconproject.com",
            "openx.net",
            "quantserve.com",
            "adsrvr.org",
            "advertising.com",
            "adroll.com",
            "adform.net",
            "media.net",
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
            "mgid.com",
            "revcontent.com",
            "zergnet.com",
            "exoclick.com",
            "trafficjunky.net",
            "juicyads.com",
            "clickadu.com",
            "hilltopads.net",
            "adsterra.com",
            "a-ads.com",
            "carbonads.net",
            "buysellads.com",
            "serving-sys.com",
            "flashtalking.com",
            "innovid.com",
            "zemanta.com",
            "chartbeat.com",
            "newrelic.com",
            "nr-data.net",
            "mixpanel.com",
            "segment.io",
            "segment.com",
            "amplitude.com",
            "branch.io",
            "appsflyer.com",
            "adjust.com",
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
            "connect.facebook.net",
            "pixel.facebook.com",
            "analytics.tiktok.com",
            "ads-twitter.com",
            "analytics.twitter.com",
            "ads.linkedin.com",
            "px.ads.linkedin.com",
            "ads.pinterest.com",
            "ct.pinterest.com",
            "ads.reddit.com",
            "events.redditmedia.com",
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
            "skimresources.com",
            "viglink.com",
            "awin1.com",
            "anrdoezrs.net",
            "jdoqocy.com",
            "tkqlhce.com",
            "dpbolvw.net",
            "kqzyfj.com",
            "onesignal.com",
            "pushengage.com",
            "webengage.com",
        ]
        .into_iter()
        .collect()
    })
}

pub fn should_block(request_url: &str, page_domain: &str, enabled: bool, whitelist: &[String]) -> bool {
    if !enabled {
        return false;
    }
    if whitelist.iter().any(|w| w.eq_ignore_ascii_case(page_domain) && !page_domain.is_empty()) {
        return false;
    }
    let Ok(parsed) = url::Url::parse(request_url) else {
        return false;
    };
    let Some(host) = parsed.host_str() else {
        return false;
    };
    let host = host.to_lowercase();
    if host == "stryx.localhost" || host == "localhost" || host == "127.0.0.1" {
        return false;
    }
    // Never block first-party host itself
    if !page_domain.is_empty() && (host == page_domain || host.ends_with(&format!(".{page_domain}"))) {
        return false;
    }
    let set = domains();
    let mut current = host.as_str();
    loop {
        if set.contains(current) {
            return true;
        }
        match current.find('.') {
            Some(pos) => current = &current[pos + 1..],
            None => return false,
        }
    }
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
}

