// Vercel serverless multi-engine proxy for STRYX Search (Brave + DuckDuckGo + Bing + Wikipedia + Google/Bing News + Wikimedia/Bing Images + iTunes)
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function decodeEntities(str) {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;|&#039;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&hellip;/g, "…")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normUrlKey(u) {
  try {
    const p = new URL(u);
    return (p.hostname.replace(/^www\./, "") + p.pathname.replace(/\/+$/, "")).toLowerCase();
  } catch (_) {
    return String(u || "").replace(/\/+$/, "").toLowerCase();
  }
}

function getDomain(u) {
  try { return new URL(u).hostname.replace(/^www\./, ""); } catch (_) { return ""; }
}

function resolveDdgHref(href) {
  const clean = String(href || "").replace(/&amp;/g, "&");
  const m = clean.match(/[?&]uddg=([^&]+)/);
  if (m) {
    try { return decodeURIComponent(m[1]); } catch (_) {}
  }
  return clean.startsWith("//") ? "https:" + clean : clean;
}

function parseDdgHtml(html, limit = 16) {
  const out = [];
  const re = /class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:class="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|div)>)?/g;
  let m;
  while ((m = re.exec(html)) && out.length < limit) {
    const url = resolveDdgHref(m[1]);
    const title = decodeEntities(m[2]);
    const snippet = decodeEntities(m[3] || "");
    if (!title || !url.startsWith("http") || url.includes("duckduckgo.com/y.js")) continue;
    out.push({ title, url, domain: getDomain(url), snippet });
  }
  return out;
}

function decodeBingCk(raw) {
  try {
    const u = new URL(raw).searchParams.get("u") || "";
    if (!u.startsWith("a1")) return null;
    const decoded = Buffer.from(u.slice(2).replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
    return decoded.startsWith("http") ? decoded : null;
  } catch (_) {
    return null;
  }
}

function parseBingHtml(html, limit = 16) {
  const out = [];
  const blocks = String(html || "").split('<li class="b_algo"').slice(1);
  for (const b of blocks) {
    if (out.length >= limit) break;
    const h2 = b.match(/<h2[^>]*>[\s\S]*?href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!h2) continue;
    let url = decodeEntities(h2[1]);
    if (url.includes("bing.com/ck/a")) url = decodeBingCk(url) || "";
    if (!url.startsWith("http")) continue;
    const title = decodeEntities(h2[2]);
    const snMatch = b.match(/<p[^>]*>([\s\S]*?)<\/p>/);
    const snippet = decodeEntities(snMatch ? snMatch[1] : "");
    if (title) out.push({ title, url, domain: getDomain(url), snippet });
  }
  return out;
}

function parseBraveHtml(html, limit = 16) {
  const out = [];
  const blocks = String(html || "").split('data-type="web"').slice(1);
  for (const b of blocks) {
    if (out.length >= limit) break;
    const hrefM = b.match(/href="(https:\/\/[^"]+)"/);
    if (!hrefM) continue;
    const url = decodeEntities(hrefM[1]);
    if (url.includes("search.brave.com")) continue;
    const titleM = b.match(/class="(?:title|snippet-title)[^"]*"[^>]*>([\s\S]*?)<\/(?:div|span)>/);
    const snipM = b.match(/class="(?:snippet-description|generic-snippet)[^"]*"[^>]*>([\s\S]*?)<\/div>/);
    const title = decodeEntities(titleM ? titleM[1] : "");
    const snippet = decodeEntities(snipM ? snipM[1] : "");
    if (title && url.startsWith("http")) out.push({ title, url, domain: getDomain(url), snippet });
  }
  return out;
}

function parseBingImages(html, limit = 24) {
  const out = [];
  const seen = new Set();
  const re = /class="iusc"[^>]*m="([^"]+)"/g;
  let m;
  while ((m = re.exec(html)) && out.length < limit) {
    try {
      const obj = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#39;/g, "'"));
      const murl = obj.murl || "";
      const turl = obj.turl || murl;
      if (!turl.startsWith("http") || seen.has(murl)) continue;
      seen.add(murl);
      out.push({ title: decodeEntities(obj.t || "Image"), thumb_url: turl, image_url: murl, page_url: obj.purl || murl, source: "Bing" });
    } catch (_) {}
  }
  return out;
}

function mergeWeb(lists, limit = 24) {
  const map = new Map();
  const sources = [];
  for (const [name, items] of lists) {
    if (items.length) sources.push(name);
    items.forEach((it, idx) => {
      const k = normUrlKey(it.url);
      if (!k) return;
      const rrf = 1 / (4 + idx);
      if (map.has(k)) {
        const cur = map.get(k);
        cur.score += rrf;
        if ((it.snippet || "").length > (cur.item.snippet || "").length) cur.item.snippet = it.snippet;
        if (!cur.item.sources.includes(name)) cur.item.sources.push(name);
      } else {
        map.set(k, { score: rrf, item: { ...it, sources: [name] } });
      }
    });
  }
  const web = Array.from(map.values()).sort((a, b) => b.score - a.score).slice(0, limit).map((x) => x.item);
  return { web, sources };
}

function parseNewsRss(xml, limit = 18) {
  const out = [];
  const items = String(xml || "").split("<item>").slice(1);
  for (const it of items) {
    if (out.length >= limit) break;
    const end = it.indexOf("</item>");
    const chunk = end >= 0 ? it.slice(0, end) : it;
    const title = decodeEntities((chunk.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/) || [])[1] || "");
    const url = decodeEntities(((chunk.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || "").trim());
    const source = decodeEntities((chunk.match(/<source[^>]*>([\s\S]*?)<\/source>/) || chunk.match(/<News:Source>([\s\S]*?)<\/News:Source>/) || [])[1] || "");
    const pub_date = ((chunk.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || "").trim();
    if (title && url.startsWith("http")) out.push({ title, url, source, pub_date });
  }
  return out;
}

async function fetchText(url, lang) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    const r = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": UA, "Accept-Language": lang === "en" ? "en-US,en;q=0.9" : "fr-FR,fr;q=0.9,en;q=0.6" }
    });
    return r.ok ? await r.text() : "";
  } finally {
    clearTimeout(t);
  }
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  const q = String((req.query && req.query.q) || "").trim();
  const tab = String((req.query && req.query.t) || "web").toLowerCase();
  const lang = String((req.query && req.query.lang) || "fr") === "en" ? "en" : "fr";

  const out = { query: q, tab, web: [], images: [], news: [], videos: [], music: [], wiki: null, sources: [] };
  if (!q) return res.status(200).json(out);

  const enc = encodeURIComponent(q);
  try {
    if (tab === "images") {
      const [bingH, wikiJ] = await Promise.allSettled([
        fetchText(`https://www.bing.com/images/search?q=${enc}&form=HDRSC2&first=1`, lang),
        fetchText(`https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=18&gsrsearch=${enc}&prop=imageinfo&iiprop=url|size&iiurlwidth=480`, lang).then((t) => JSON.parse(t))
      ]);
      const seen = new Set();
      if (bingH.status === "fulfilled" && bingH.value) {
        const bi = parseBingImages(bingH.value, 24);
        if (bi.length) out.sources.push("Bing");
        bi.forEach((im) => { if (!seen.has(im.image_url)) { seen.add(im.image_url); out.images.push(im); } });
      }
      if (wikiJ.status === "fulfilled" && wikiJ.value) {
        const pages = (wikiJ.value.query && wikiJ.value.query.pages) || {};
        let added = 0;
        for (const p of Object.values(pages)) {
          const info = (p.imageinfo && p.imageinfo[0]) || {};
          const full = info.url || info.thumburl || "";
          if (!info.thumburl || /\.(pdf|djvu|ogg|webm)$/i.test(full) || seen.has(full)) continue;
          seen.add(full); added++;
          out.images.push({ title: String(p.title || "").replace(/^File:/, ""), thumb_url: info.thumburl, image_url: full, page_url: info.descriptionurl || full, source: "Wikimedia" });
        }
        if (added) out.sources.push("Wikimedia");
      }
    } else if (tab === "news") {
      const hl = lang === "en" ? "en-US&gl=US&ceid=US:en" : "fr&gl=FR&ceid=FR:fr";
      const mkt = lang === "en" ? "en-US" : "fr-FR";
      const [gXml, bXml] = await Promise.allSettled([
        fetchText(`https://news.google.com/rss/search?q=${enc}&hl=${hl}`, lang),
        fetchText(`https://www.bing.com/news/search?q=${enc}&format=rss&mkt=${mkt}`, lang)
      ]);
      const seen = new Set();
      const pushNews = (name, xml) => {
        const list = parseNewsRss(xml, 16);
        if (list.length) out.sources.push(name);
        list.forEach((n) => { const k = n.title.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.news.push(n); } });
      };
      if (gXml.status === "fulfilled") pushNews("Google News", gXml.value);
      if (bXml.status === "fulfilled") pushNews("Bing News", bXml.value);
      out.news = out.news.slice(0, 24);
    } else if (tab === "music") {
      const r = await fetch(`https://itunes.apple.com/search?term=${enc}&media=music&entity=song&limit=20`, { headers: { "User-Agent": UA } });
      const data = await r.json();
      for (const it of (data.results || [])) {
        if (!it.trackName) continue;
        out.music.push({
          track: it.trackName,
          artist: it.artistName || "",
          album: it.collectionName || "",
          artwork: String(it.artworkUrl100 || "").replace("100x100bb", "300x300bb"),
          preview_url: it.previewUrl || null,
          yt_music_url: `https://music.youtube.com/search?q=${encodeURIComponent(`${it.artistName || ""} ${it.trackName}`)}`
        });
      }
      if (out.music.length) out.sources.push("iTunes");
    } else if (tab === "videos") {
      const vq = encodeURIComponent(q + " site:youtube.com");
      const [ddgH, bingH] = await Promise.allSettled([
        fetchText(`https://html.duckduckgo.com/html/?q=${vq}`, lang),
        fetchText(`https://www.bing.com/search?q=${vq}&setlang=${lang}`, lang)
      ]);
      const merged = mergeWeb([
        ["DDG", ddgH.status === "fulfilled" ? parseDdgHtml(ddgH.value, 16) : []],
        ["Bing", bingH.status === "fulfilled" ? parseBingHtml(bingH.value, 16) : []]
      ], 20);
      out.sources = merged.sources;
      out.videos = merged.web.map((w) => {
        const m = w.url.match(/[?&]v=([A-Za-z0-9_-]{8,})|youtu\.be\/([A-Za-z0-9_-]{8,})/);
        const id = m ? (m[1] || m[2]) : "";
        return { title: w.title, url: w.url, channel: w.domain, thumbnail: id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null, snippet: w.snippet };
      });
    } else {
      const kl = lang === "en" ? "us-en" : "fr-fr";
      const [braveH, ddgH, bingH, wikiT] = await Promise.allSettled([
        fetchText(`https://search.brave.com/search?q=${enc}&source=web`, lang),
        fetchText(`https://html.duckduckgo.com/html/?q=${enc}&kl=${kl}`, lang),
        fetchText(`https://www.bing.com/search?q=${enc}&count=15&setlang=${lang}`, lang),
        fetchText(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(q.replace(/ /g, "_"))}`, lang)
      ]);
      const merged = mergeWeb([
        ["Brave", braveH.status === "fulfilled" ? parseBraveHtml(braveH.value, 16) : []],
        ["DDG", ddgH.status === "fulfilled" ? parseDdgHtml(ddgH.value, 16) : []],
        ["Bing", bingH.status === "fulfilled" ? parseBingHtml(bingH.value, 16) : []]
      ], 24);
      out.web = merged.web;
      out.sources = merged.sources;
      if (wikiT.status === "fulfilled" && wikiT.value) {
        try {
          const w = JSON.parse(wikiT.value);
          if (w && w.extract && w.type !== "disambiguation") {
            out.wiki = {
              title: w.title,
              description: w.description || "",
              extract: w.extract,
              url: (w.content_urls && w.content_urls.desktop && w.content_urls.desktop.page) || "",
              thumbnail: (w.thumbnail && w.thumbnail.source) || null
            };
          }
        } catch (_) {}
      }
      if (!out.web.length && !out.wiki) {
        out.error = "Les moteurs de recherche n'ont pas répondu — réessayez ou ouvrez la recherche sur Google/Bing/Brave.";
      }
    }
  } catch (_) {
    out.error = "STRYX Search est temporairement indisponible.";
  }
  return res.status(200).json(out);
};
