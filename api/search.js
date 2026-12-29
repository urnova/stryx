// Vercel serverless proxy for STRYX Search (free, zero API keys!)
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function decodeEntities(str) {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function resolveDdgHref(href) {
  const clean = String(href || "").replace(/&amp;/g, "&");
  const m = clean.match(/[?&]uddg=([^&]+)/);
  if (m) {
    try { return decodeURIComponent(m[1]); } catch (_) {}
  }
  return clean.startsWith("//") ? "https:" + clean : clean;
}

function parseDdgHtml(html, limit = 15) {
  const out = [];
  const re = /class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:class="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|div)>)?/g;
  let m;
  while ((m = re.exec(html)) && out.length < limit) {
    const url = resolveDdgHref(m[1]);
    const title = decodeEntities(m[2]);
    const snippet = decodeEntities(m[3] || "");
    if (!title || !url.startsWith("http")) continue;
    let domain = "";
    try { domain = new URL(url).hostname.replace(/^www\./, ""); } catch (_) {}
    out.push({ title, url, domain, snippet });
  }
  return out;
}

function parseNewsRss(xml, limit = 16) {
  const out = [];
  const items = String(xml || "").split("<item>").slice(1);
  for (const it of items) {
    if (out.length >= limit) break;
    const end = it.indexOf("</item>");
    const chunk = end >= 0 ? it.slice(0, end) : it;
    const title = decodeEntities((chunk.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/) || [])[1] || "");
    const url = ((chunk.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || "").trim();
    const source = decodeEntities((chunk.match(/<source[^>]*>([\s\S]*?)<\/source>/) || [])[1] || "");
    const pub_date = ((chunk.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || "").trim();
    if (title && url.startsWith("http")) out.push({ title, url, source, pub_date });
  }
  return out;
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  const q = String((req.query && req.query.q) || "").trim();
  const tab = String((req.query && req.query.t) || "web").toLowerCase();
  const lang = String((req.query && req.query.lang) || "fr") === "en" ? "en" : "fr";

  const out = { query: q, tab, web: [], images: [], news: [], videos: [], music: [], wiki: null };
  if (!q) return res.status(200).json(out);

  const enc = encodeURIComponent(q);
  try {
    if (tab === "images") {
      const r = await fetch(`https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=24&gsrsearch=${enc}&prop=imageinfo&iiprop=url|size&iiurlwidth=480`, { headers: { "User-Agent": UA } });
      const data = await r.json();
      const pages = (data && data.query && data.query.pages) || {};
      for (const p of Object.values(pages)) {
        const info = (p.imageinfo && p.imageinfo[0]) || {};
        const full = info.url || info.thumburl || "";
        if (!info.thumburl || /\.(pdf|djvu|ogg|webm)$/i.test(full)) continue;
        out.images.push({ title: String(p.title || "").replace(/^File:/, ""), thumb_url: info.thumburl, image_url: full, page_url: info.descriptionurl || full });
      }
    } else if (tab === "news") {
      const hl = lang === "en" ? "en-US&gl=US&ceid=US:en" : "fr&gl=FR&ceid=FR:fr";
      const r = await fetch(`https://news.google.com/rss/search?q=${enc}&hl=${hl}`, { headers: { "User-Agent": UA } });
      out.news = parseNewsRss(await r.text(), 16);
    } else if (tab === "music") {
      const r = await fetch(`https://itunes.apple.com/search?term=${enc}&media=music&entity=song&limit=18`, { headers: { "User-Agent": UA } });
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
    } else if (tab === "videos") {
      const r = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q + " site:youtube.com")}`, { headers: { "User-Agent": UA } });
      const list = parseDdgHtml(await r.text(), 16);
      out.videos = list.map((w) => {
        const m = w.url.match(/[?&]v=([A-Za-z0-9_-]{8,})|youtu\.be\/([A-Za-z0-9_-]{8,})/);
        const id = m ? (m[1] || m[2]) : "";
        return { title: w.title, url: w.url, channel: w.domain, thumbnail: id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null };
      });
    } else {
      const [ddgRes, wikiRes] = await Promise.allSettled([
        fetch(`https://html.duckduckgo.com/html/?q=${enc}&kl=${lang === "en" ? "us-en" : "fr-fr"}`, { headers: { "User-Agent": UA } }).then((r) => r.text()),
        fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(q.replace(/ /g, "_"))}`, { headers: { "User-Agent": "STRYXSearch/0.10 (https://stryx.astraltechnologie.fr)" } }).then((r) => (r.ok ? r.json() : null))
      ]);
      if (ddgRes.status === "fulfilled") out.web = parseDdgHtml(ddgRes.value, 16);
      if (wikiRes.status === "fulfilled" && wikiRes.value && wikiRes.value.extract && wikiRes.value.type !== "disambiguation") {
        const w = wikiRes.value;
        out.wiki = {
          title: w.title,
          description: w.description || "",
          extract: w.extract,
          url: (w.content_urls && w.content_urls.desktop && w.content_urls.desktop.page) || "",
          thumbnail: (w.thumbnail && w.thumbnail.source) || null
        };
      }
    }
    res.setHeader("Cache-Control", "s-maxage=120, stale-while-revalidate=300");
    return res.status(200).json(out);
  } catch (e) {
    return res.status(502).json({ ...out, error: "Recherche temporairement inaccessible." });
  }
};

