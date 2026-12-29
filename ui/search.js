(function () {
  const send = window.STRYX_BRAND.send;
  document.getElementById("ssLogo").innerHTML = window.STRYX_BRAND.markSvg;
  document.getElementById("ssWordmark").innerHTML = window.STRYX_BRAND.wordmarkSvg;

  const params = new URLSearchParams(location.search);
  let curQuery = (params.get("q") || "").trim();
  let curTab = (params.get("t") || "web").toLowerCase();
  let reqSeq = 0;

  const input = document.getElementById("ssInput");
  const statusEl = document.getElementById("ssStatus");
  const calcEl = document.getElementById("ssCalc");
  const layoutEl = document.getElementById("ssLayout");
  const resultsEl = document.getElementById("ssResults");
  const asideEl = document.getElementById("ssAside");
  const playerEl = document.getElementById("ssPlayer");
  const audioEl = document.getElementById("ssAudio");

  input.value = curQuery;
  updateTabUI();

  function updateTabUI() {
    document.querySelectorAll(".ss-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === curTab);
    });
  }

  function runSearch() {
    curQuery = (input.value || "").trim();
    if (!curQuery) {
      resultsEl.innerHTML = `<div class="ss-status">Saisissez une recherche, un calcul (ex: <code>(128*4)+16</code>) ou un raccourci (<code>!g</code>, <code>!yt</code>, <code>!gh</code>, <code>!w</code>, <code>!ytm</code>).</div>`;
      asideEl.classList.add("hidden");
      calcEl.classList.add("hidden");
      layoutEl.classList.add("single");
      return;
    }
    document.title = `${curQuery} — STRYX Search`;
    try {
      const nextUrl = `/search?q=${encodeURIComponent(curQuery)}&t=${encodeURIComponent(curTab)}`;
      history.replaceState(null, "", nextUrl);
    } catch (_) {}
    reqSeq += 1;
    statusEl.textContent = "Recherche en cours…";
    statusEl.classList.remove("hidden");
    resultsEl.innerHTML = "";
    asideEl.classList.add("hidden");
    calcEl.classList.add("hidden");
    send("stryx_search_query", { reqId: reqSeq, query: curQuery, tab: curTab });
  }

  function renderResults(data) {
    if (!data || data.reqId !== reqSeq) return;
    if (data.redirect_url) {
      location.href = data.redirect_url;
      return;
    }
    statusEl.classList.add("hidden");
    resultsEl.innerHTML = "";

    if (data.calculator) {
      calcEl.innerHTML = `<small></small><strong></strong>`;
      calcEl.querySelector("small").textContent = `${data.calculator.expression} =`;
      calcEl.querySelector("strong").textContent = data.calculator.result;
      calcEl.classList.remove("hidden");
    } else {
      calcEl.classList.add("hidden");
    }

    if (data.error) {
      statusEl.textContent = data.error;
      statusEl.classList.remove("hidden");
    }

    const tab = data.tab || curTab;
    if (tab === "images") {
      layoutEl.classList.add("single");
      asideEl.classList.add("hidden");
      const grid = document.createElement("div");
      grid.className = "ss-img-grid";
      (data.images || []).forEach((im) => {
        const a = document.createElement("a");
        a.className = "ss-img-card";
        a.href = im.page_url || im.image_url;
        const img = document.createElement("img");
        img.src = im.thumb_url;
        img.loading = "lazy";
        img.referrerPolicy = "no-referrer";
        const sp = document.createElement("span");
        sp.textContent = im.title || "Image";
        a.appendChild(img);
        a.appendChild(sp);
        grid.appendChild(a);
      });
      if (!grid.children.length && !data.error) {
        resultsEl.innerHTML = `<div class="ss-status">Aucune image trouvée.</div>`;
      } else {
        resultsEl.appendChild(grid);
      }
      return;
    }

    if (tab === "news") {
      layoutEl.classList.add("single");
      asideEl.classList.add("hidden");
      (data.news || []).forEach((n) => {
        const a = document.createElement("a");
        a.className = "ss-news-card";
        a.href = n.url;
        const st = document.createElement("strong");
        st.textContent = n.title;
        const sm = document.createElement("small");
        sm.textContent = [n.source, n.pub_date].filter(Boolean).join(" • ");
        a.appendChild(st);
        a.appendChild(sm);
        resultsEl.appendChild(a);
      });
      if (!resultsEl.children.length && !data.error) {
        resultsEl.innerHTML = `<div class="ss-status">Aucune actualité trouvée.</div>`;
      }
      return;
    }

    if (tab === "videos") {
      layoutEl.classList.add("single");
      asideEl.classList.add("hidden");
      const grid = document.createElement("div");
      grid.className = "ss-vid-grid";
      (data.videos || []).forEach((v) => {
        const a = document.createElement("a");
        a.className = "ss-vid-card";
        a.href = v.url;
        if (v.thumbnail) {
          const img = document.createElement("img");
          img.src = v.thumbnail;
          img.loading = "lazy";
          img.referrerPolicy = "no-referrer";
          a.appendChild(img);
        }
        const body = document.createElement("div");
        body.className = "ss-vid-body";
        const st = document.createElement("strong");
        st.textContent = v.title;
        const sm = document.createElement("small");
        sm.textContent = v.channel || "YouTube";
        body.appendChild(st);
        body.appendChild(sm);
        a.appendChild(body);
        grid.appendChild(a);
      });
      if (!grid.children.length && !data.error) {
        resultsEl.innerHTML = `<div class="ss-status">Aucune vidéo trouvée.</div>`;
      } else {
        resultsEl.appendChild(grid);
      }
      return;
    }

    if (tab === "music") {
      layoutEl.classList.add("single");
      asideEl.classList.add("hidden");
      const grid = document.createElement("div");
      grid.className = "ss-mus-grid";
      (data.music || []).forEach((m) => {
        const card = document.createElement("div");
        card.className = "ss-mus-card";
        if (m.artwork) {
          const img = document.createElement("img");
          img.src = m.artwork;
          img.loading = "lazy";
          card.appendChild(img);
        }
        const meta = document.createElement("div");
        meta.className = "ss-mus-meta";
        const st = document.createElement("strong"); st.textContent = m.track;
        const sm = document.createElement("small"); sm.textContent = [m.artist, m.album].filter(Boolean).join(" • ");
        const acts = document.createElement("div"); acts.className = "ss-mus-acts";
        if (m.preview_url) {
          const pb = document.createElement("button");
          pb.type = "button";
          pb.textContent = "▶ Extrait 30s";
          pb.addEventListener("click", () => {
            document.getElementById("ssPlArt").src = m.artwork || "";
            document.getElementById("ssPlTitle").textContent = m.track;
            document.getElementById("ssPlArtist").textContent = m.artist;
            audioEl.src = m.preview_url;
            playerEl.classList.remove("hidden");
            audioEl.play().catch(() => {});
          });
          acts.appendChild(pb);
        }
        const yt = document.createElement("a");
        yt.href = m.yt_music_url;
        yt.textContent = "YT Music ↗";
        acts.appendChild(yt);
        meta.appendChild(st); meta.appendChild(sm); meta.appendChild(acts);
        card.appendChild(meta);
        grid.appendChild(card);
      });
      if (!grid.children.length && !data.error) {
        resultsEl.innerHTML = `<div class="ss-status">Aucun titre trouvé.</div>`;
      } else {
        resultsEl.appendChild(grid);
      }
      return;
    }

    // Default: Web + Wikipedia Knowledge Panel
    (data.web || []).forEach((w) => {
      const card = document.createElement("article");
      card.className = "ss-web-card";
      const top = document.createElement("div");
      top.className = "ss-web-top";
      if (w.domain) {
        const fav = document.createElement("img");
        fav.src = `https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(w.domain)}`;
        fav.referrerPolicy = "no-referrer";
        fav.onerror = () => fav.remove();
        top.appendChild(fav);
      }
      const domSp = document.createElement("span");
      domSp.textContent = w.domain || w.url;
      top.appendChild(domSp);
      const a = document.createElement("a");
      a.className = "ss-web-title";
      a.href = w.url;
      a.textContent = w.title;
      const snip = document.createElement("p");
      snip.className = "ss-web-snip";
      snip.textContent = w.snippet || "";
      card.appendChild(top);
      card.appendChild(a);
      if (w.snippet) card.appendChild(snip);
      resultsEl.appendChild(card);
    });
    if (!resultsEl.children.length && !data.error && !data.calculator) {
      resultsEl.innerHTML = `<div class="ss-status">Aucun résultat direct. Essayez un autre mot-clé ou un moteur en haut à droite.</div>`;
    }

    if (data.wiki) {
      asideEl.innerHTML = "";
      if (data.wiki.thumbnail) {
        const img = document.createElement("img");
        img.src = data.wiki.thumbnail;
        img.referrerPolicy = "no-referrer";
        asideEl.appendChild(img);
      }
      const h3 = document.createElement("h3"); h3.textContent = data.wiki.title;
      asideEl.appendChild(h3);
      if (data.wiki.description) {
        const desc = document.createElement("div"); desc.className = "desc"; desc.textContent = data.wiki.description;
        asideEl.appendChild(desc);
      }
      const p = document.createElement("p"); p.textContent = data.wiki.extract;
      asideEl.appendChild(p);
      if (data.wiki.url) {
        const link = document.createElement("a"); link.href = data.wiki.url; link.textContent = "Lire sur Wikipédia ↗";
        asideEl.appendChild(link);
      }
      asideEl.classList.remove("hidden");
      layoutEl.classList.remove("single");
    } else {
      asideEl.classList.add("hidden");
      layoutEl.classList.add("single");
    }
  }

  window.__stryxSearchResults = renderResults;
  window.__stryxApplyState = function (st) {
    if (st && st.settings) {
      window.STRYX_BRAND.applyUiTheme(st.settings.ui_theme || "dark", st.resolvedUiTheme);
      window.STRYX_BRAND.applyAccent(st.settings.accent_color || "#ffffff");
    }
  };

  document.getElementById("ssForm").addEventListener("submit", (e) => {
    e.preventDefault();
    runSearch();
  });
  document.querySelectorAll(".ss-tab").forEach((b) => {
    b.addEventListener("click", () => {
      curTab = b.dataset.tab;
      updateTabUI();
      if (curQuery) runSearch();
    });
  });
  document.querySelectorAll("#ssEngines button").forEach((b) => {
    b.addEventListener("click", () => {
      const q = encodeURIComponent((input.value || curQuery).trim());
      const eng = b.dataset.eng;
      const map = {
        google: `https://www.google.com/search?q=${q}`,
        duckduckgo: `https://duckduckgo.com/?q=${q}`,
        bing: `https://www.bing.com/search?q=${q}`,
        brave: `https://search.brave.com/search?q=${q}`
      };
      if (map[eng]) location.href = map[eng];
    });
  });
  document.getElementById("ssPlClose").addEventListener("click", () => {
    audioEl.pause();
    playerEl.classList.add("hidden");
  });

  if (curQuery) runSearch();
  else resultsEl.innerHTML = `<div class="ss-status">Saisissez une recherche, un calcul (ex: <code>(128*4)+16</code>) ou un raccourci (<code>!g</code>, <code>!yt</code>, <code>!gh</code>, <code>!w</code>, <code>!ytm</code>).</div>`;
})();

