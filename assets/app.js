(function () {
  "use strict";

  const CATALOG = window.TTTL_CATALOG || { site: {}, novels: [], upcomingNovels: [] };
  window.TTTL_PARTS = window.TTTL_PARTS || {};
  window.TTTL_GLOSSARY = window.TTTL_GLOSSARY || {};
  window.TTTL_CHATBOT_DB = window.TTTL_CHATBOT_DB || {};

  const STORAGE_KEY = "tttl_reader_state_v1";
  const ASSET_VERSION = "20261217c";
  const DEFAULT_SLUG = "truyen-ky-thanh-linh";
  const CHATBOT_FILES = {
    "truyen-ky-thanh-linh": "data/chatbot-tttl.js",
    "hoang-to": "data/chatbot-hoang-to.js",
    "to-long": "data/chatbot-to-long.js"
  };

  const NOVELS = CATALOG.novels || [];
  const NOVELS_BY_SLUG = {};
  NOVELS.forEach((n) => {
    NOVELS_BY_SLUG[n.slug] = n;
  });

  const DEFAULT_SETTINGS = {
    theme: "paper",
    font: "lora",
    fontSize: 19,
    lineHeight: 1.85,
    width: 760,
    align: "left",
    showLore: true,
    hideOutlineSpoilers: true,
    ttsVoiceURI: "",
    ttsRate: 1.05,
    ttsPitch: 1.0,
    ttsPreset: "natural",
    ttsPauseMode: "smooth",
    ttsAutoNext: true,
    ttsAutoScroll: true,
    ttsReadLore: false
  };

  let state = loadState();
  let currentNovelSlug = null;
  let currentChapterNum = null;
  let searchScope = "all";
  let homeActiveTab = "intro";
  let homeVolumeFilter = 1;
  let homePartFilter = 0;
  let homeChapterQuery = "";
  let homeGlossaryQuery = "";
  let tocDrawerVol = 0;
  let libraryFilter = "all";
  const pendingChatbot = {};

  const pendingParts = {};
  const pendingGlossary = {};
  let pendingLore = null;
  let deepAllPromise = null;

  const appRoot = document.getElementById("app-root");
  const readProgressEl = document.getElementById("read-progress");
  const backdropEl = document.getElementById("overlay-backdrop");
  const tocDrawerEl = document.getElementById("toc-drawer");
  const bookmarksDrawerEl = document.getElementById("bookmarks-drawer");
  const settingsPanelEl = document.getElementById("settings-panel");
  const searchModalEl = document.getElementById("search-modal");
  const mobileNavEl = document.getElementById("mobile-nav-drawer");

  function getNovel(slug) {
    return NOVELS_BY_SLUG[slug] || NOVELS[0];
  }

  function makeEmptyNovelProgress() {
    return {
      lastChapter: 1,
      readChapters: [],
      scrollMap: {},
      ttsMap: {}
    };
  }

  function loadState() {
    const base = {
      activeNovel: DEFAULT_SLUG,
      novels: {},
      bookmarks: [],
      settings: Object.assign({}, DEFAULT_SETTINGS)
    };
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          base.activeNovel =
            parsed.activeNovel && NOVELS_BY_SLUG[parsed.activeNovel]
              ? parsed.activeNovel
              : DEFAULT_SLUG;
          base.settings = Object.assign({}, DEFAULT_SETTINGS, parsed.settings || {});
          base.bookmarks = Array.isArray(parsed.bookmarks)
            ? parsed.bookmarks.map((b) => ({
                novelSlug: b.novelSlug || DEFAULT_SLUG,
                chapter: Number(b.chapter) || 1,
                title: String(b.title || ""),
                savedAt: String(b.savedAt || "")
              }))
            : [];
          if (parsed.novels && typeof parsed.novels === "object") {
            Object.keys(parsed.novels).forEach((slug) => {
              const p = parsed.novels[slug] || {};
              base.novels[slug] = {
                lastChapter: Number(p.lastChapter) || 1,
                readChapters: Array.isArray(p.readChapters) ? p.readChapters : [],
                scrollMap: p.scrollMap && typeof p.scrollMap === "object" ? p.scrollMap : {},
                ttsMap: p.ttsMap && typeof p.ttsMap === "object" ? p.ttsMap : {}
              };
            });
          } else {
            // Di chuyển dữ liệu bản cũ sang bộ đầu tay
            base.novels[DEFAULT_SLUG] = {
              lastChapter: Number(parsed.lastChapter) || 1,
              readChapters: Array.isArray(parsed.readChapters) ? parsed.readChapters : [],
              scrollMap:
                parsed.scrollMap && typeof parsed.scrollMap === "object" ? parsed.scrollMap : {},
              ttsMap: parsed.ttsMap && typeof parsed.ttsMap === "object" ? parsed.ttsMap : {}
            };
          }
        }
      }
    } catch (e) {
      // Bỏ qua lỗi đọc bộ nhớ cục bộ
    }
    NOVELS.forEach((n) => {
      if (!base.novels[n.slug]) {
        base.novels[n.slug] = makeEmptyNovelProgress();
      }
    });
    return base;
  }

  function getProgress(slug) {
    const s = slug && NOVELS_BY_SLUG[slug] ? slug : DEFAULT_SLUG;
    if (!state.novels[s]) state.novels[s] = makeEmptyNovelProgress();
    return state.novels[s];
  }

  function trimNumericMap(obj, maxKeys) {
    if (!obj || typeof obj !== "object") return;
    const keys = Object.keys(obj);
    if (keys.length > maxKeys) {
      const dropCount = keys.length - maxKeys;
      for (let i = 0; i < dropCount; i++) {
        delete obj[keys[i]];
      }
    }
  }

  function saveState() {
    try {
      Object.keys(state.novels).forEach((slug) => {
        trimNumericMap(state.novels[slug].ttsMap, 60);
        trimNumericMap(state.novels[slug].scrollMap, 60);
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      // Bỏ qua lỗi tràn bộ nhớ
    }
  }

  function normalizeVi(str) {
    return String(str || "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  }

  function escHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error("Không thể tải dữ liệu: " + src));
      document.head.appendChild(s);
    });
  }

  function ensurePartLoaded(slug, partNum) {
    const novel = getNovel(slug);
    const s = novel.slug;
    window.TTTL_PARTS[s] = window.TTTL_PARTS[s] || {};
    if (window.TTTL_PARTS[s][partNum]) {
      return Promise.resolve(window.TTTL_PARTS[s][partNum]);
    }
    const key = s + ":" + partNum;
    if (!pendingParts[key]) {
      const pad = String(partNum).padStart(3, "0");
      const src = "data/parts/" + novel.partsSubdir + "/part-" + pad + ".js?v=" + ASSET_VERSION;
      pendingParts[key] = loadScriptOnce(src).then(() => window.TTTL_PARTS[s][partNum]);
    }
    return pendingParts[key];
  }

  function ensureGlossaryLoaded(slug) {
    const novel = getNovel(slug);
    const s = novel.slug;
    if (window.TTTL_GLOSSARY[s]) {
      return Promise.resolve(window.TTTL_GLOSSARY[s]);
    }
    if (!pendingGlossary[s]) {
      pendingGlossary[s] = loadScriptOnce(novel.glossaryFile + "?v=" + ASSET_VERSION).then(
        () => window.TTTL_GLOSSARY[s] || []
      );
    }
    return pendingGlossary[s];
  }

  function ensureLoreLoaded() {
    if (window.TTTL_LORE) {
      return Promise.resolve(window.TTTL_LORE);
    }
    if (!pendingLore) {
      pendingLore = loadScriptOnce("data/lore-data.js?v=" + ASSET_VERSION).then(
        () => window.TTTL_LORE
      );
    }
    return pendingLore;
  }

  function ensureChatbotLoaded(slug) {
    if (slug === "all") {
      const slugs = Object.keys(CHATBOT_FILES);
      return Promise.all(slugs.map((s) => ensureChatbotLoaded(s))).then(() => {
        const res = {};
        slugs.forEach((s) => {
          res[s] = window.TTTL_CHATBOT_DB[s] || null;
        });
        return res;
      });
    }
    const target = CHATBOT_FILES[slug] ? slug : DEFAULT_SLUG;
    if (window.TTTL_CHATBOT_DB[target]) {
      return Promise.resolve(window.TTTL_CHATBOT_DB[target]);
    }
    if (!pendingChatbot[target]) {
      pendingChatbot[target] = loadScriptOnce(CHATBOT_FILES[target] + "?v=" + ASSET_VERSION).then(
        () => window.TTTL_CHATBOT_DB[target] || null
      );
    }
    return pendingChatbot[target];
  }

  function ensureAllPartsLoaded(onProgress) {
    if (deepAllPromise) return deepAllPromise;
    const allJobs = [];
    NOVELS.forEach((n) => {
      n.parts.forEach((p) => {
        allJobs.push({ slug: n.slug, partNum: p.num });
      });
    });
    const total = allJobs.length;
    let done = 0;
    const promises = allJobs.map((job) =>
      ensurePartLoaded(job.slug, job.partNum).then(() => {
        done++;
        if (onProgress) onProgress(done, total);
      })
    );
    deepAllPromise = Promise.all(promises);
    return deepAllPromise;
  }

  function countLoadedPartsAll() {
    let n = 0;
    NOVELS.forEach((nov) => {
      if (window.TTTL_PARTS[nov.slug]) {
        n += Object.keys(window.TTTL_PARTS[nov.slug]).length;
      }
    });
    return n;
  }

  function applySettings() {
    const s = state.settings;
    document.documentElement.setAttribute("data-theme", s.theme);
    let fontStack = "'Lora', Georgia, 'Times New Roman', serif";
    if (s.font === "noto") {
      fontStack = "'Noto Serif', Georgia, 'Times New Roman', serif";
    } else if (s.font === "sans") {
      fontStack = "'Be Vietnam Pro', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    }
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty("--reader-font", fontStack);
    rootStyle.setProperty("--reader-size", s.fontSize + "px");
    rootStyle.setProperty("--reader-lh", String(s.lineHeight));
    rootStyle.setProperty("--reader-width", s.width + "px");
    rootStyle.setProperty("--reader-align", s.align);

    document.body.classList.toggle("hide-lore", !s.showLore);

    document.querySelectorAll("#theme-swatches .swatch").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.themeVal === s.theme);
    });
    document.querySelectorAll("#font-choices button").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.fontVal === s.font);
    });
    document.querySelectorAll("#width-choices button").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.widthVal) === s.width);
    });
    document.querySelectorAll("#align-choices button").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.alignVal === s.align);
    });
    document.querySelectorAll("#lore-toggle-choices button").forEach((btn) => {
      const want = btn.dataset.loreVal === "show";
      btn.classList.toggle("active", want === s.showLore);
    });
    const fsVal = document.getElementById("val-font-size");
    const lhVal = document.getElementById("val-line-height");
    if (fsVal) fsVal.textContent = String(s.fontSize);
    if (lhVal) lhVal.textContent = s.lineHeight.toFixed(2);
  }

  function updateHeaderLinks() {
    const contBtn = document.getElementById("nav-continue");
    const mobCont = document.getElementById("mobile-nav-continue");
    const activeSlug = currentNovelSlug || state.activeNovel || DEFAULT_SLUG;
    const novel = getNovel(activeSlug);
    const prog = getProgress(novel.slug);
    const ch = prog.lastChapter || 1;
    const href = "#/doc/" + novel.slug + "/" + ch;
    const shortTag = novel.slug === "hoang-to" ? "HT" : "TL";
    if (contBtn) {
      contBtn.href = href;
      contBtn.textContent =
        prog.readChapters.length > 0 ? "Đọc Tiếp (" + shortTag + " Ch." + ch + ")" : "Đọc Tiếp";
    }
    if (mobCont) {
      mobCont.href = href;
      mobCont.textContent = "Đọc Tiếp (" + novel.title + " · Ch." + ch + ")";
    }
    const bmDot = document.getElementById("bookmark-count");
    if (bmDot) {
      if (state.bookmarks.length > 0) {
        bmDot.hidden = false;
        bmDot.textContent = String(state.bookmarks.length);
      } else {
        bmDot.hidden = true;
      }
    }
  }

  function setActiveNav(key) {
    document.querySelectorAll(".nav-link, .mobile-nav-link").forEach((el) => {
      el.classList.toggle("active", el.dataset.nav === key);
    });
  }

  function closeAllOverlays() {
    backdropEl.hidden = true;
    tocDrawerEl.hidden = true;
    bookmarksDrawerEl.hidden = true;
    settingsPanelEl.hidden = true;
    searchModalEl.hidden = true;
  }

  function openOverlay(el) {
    closeAllOverlays();
    backdropEl.hidden = false;
    el.hidden = false;
  }

  function getPartsLookup(novel) {
    const map = {};
    novel.parts.forEach((p) => {
      map[p.num] = p;
    });
    return map;
  }

  function renderTocDrawer(filterText) {
    const listEl = document.getElementById("drawer-toc-list");
    const progEl = document.getElementById("drawer-toc-progress");
    if (!listEl) return;

    const novel = getNovel(currentNovelSlug || state.activeNovel);
    const prog = getProgress(novel.slug);
    progEl.textContent =
      novel.title +
      " · Đã đọc " +
      prog.readChapters.length +
      "/" +
      novel.chapters.length +
      " ch.";

    const q = normalizeVi(filterText || "");
    const partsByNum = getPartsLookup(novel);

    if (!tocDrawerVol || tocDrawerVol > novel.volumes.length) {
      const curObj = currentChapterNum
        ? novel.chapters.find((c) => c.num === currentChapterNum)
        : novel.chapters.find((c) => c.num === prog.lastChapter);
      tocDrawerVol = curObj ? curObj.volume : 1;
    }

    let html = "";
    if (!q && novel.volumes.length > 1) {
      html += '<div class="drawer-filter" style="display:flex;flex-wrap:wrap;gap:4px;padding:8px 12px">';
      novel.volumes.forEach((v) => {
        html +=
          '<button type="button" class="part-pill ' +
          (tocDrawerVol === v.num ? "active" : "") +
          '" data-drawer-vol="' +
          v.num +
          '">Q.' +
          v.num +
          "</button>";
      });
      html += "</div>";
    }

    let lastPart = 0;
    novel.chapters.forEach((ch) => {
      if (!q && novel.volumes.length > 1 && ch.volume !== tocDrawerVol) return;
      if (q) {
        const match =
          String(ch.num).includes(q) ||
          normalizeVi("Chuong " + ch.num + " " + ch.title).includes(q);
        if (!match) return;
      }
      if (ch.part !== lastPart) {
        lastPart = ch.part;
        const pMeta = partsByNum[ch.part];
        html +=
          '<div class="drawer-part-label">Q' +
          ch.volume +
          " · Phần " +
          String(ch.part).padStart(2, "0") +
          ": " +
          escHtml(pMeta ? pMeta.title : "") +
          "</div>";
      }
      const cls = ["drawer-ch-link"];
      if (currentNovelSlug === novel.slug && currentChapterNum === ch.num) cls.push("is-current");
      if (prog.readChapters.includes(ch.num)) cls.push("is-read");
      html +=
        '<a href="#/doc/' +
        novel.slug +
        "/" +
        ch.num +
        '" class="' +
        cls.join(" ") +
        '">' +
        "<span><strong>Ch." +
        ch.num +
        "</strong> " +
        escHtml(ch.title) +
        "</span>" +
        '<span class="ch-meta">' +
        ch.words.toLocaleString("vi-VN") +
        " từ</span></a>";
    });
    listEl.innerHTML = html || '<div class="search-empty">Không có chương phù hợp.</div>';

    listEl.querySelectorAll("[data-drawer-vol]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        tocDrawerVol = Number(btn.dataset.drawerVol);
        renderTocDrawer(document.getElementById("drawer-toc-filter").value || "");
      });
    });

    if (currentChapterNum) {
      const curLink = listEl.querySelector(".is-current");
      if (curLink && typeof curLink.scrollIntoView === "function") {
        curLink.scrollIntoView({ block: "center" });
      }
    }
  }

  function renderBookmarksDrawer() {
    const listEl = document.getElementById("bookmarks-list");
    if (!listEl) return;
    if (state.bookmarks.length === 0) {
      listEl.innerHTML =
        '<div class="search-empty">Chưa có dấu trang nào. Khi đang đọc chương, bấm nút <strong>Lưu / Đánh Dấu</strong> để ghi nhớ nhanh vị trí.</div>';
      return;
    }
    listEl.innerHTML = state.bookmarks
      .slice()
      .sort((a, b) => a.chapter - b.chapter)
      .map((bm, idx) => {
        const nov = getNovel(bm.novelSlug || DEFAULT_SLUG);
        return (
          '<div class="bookmark-row">' +
          '<a href="#/doc/' +
          nov.slug +
          "/" +
          bm.chapter +
          '" data-close-bm>' +
          "<strong>[" +
          escHtml(nov.title) +
          "] Ch." +
          bm.chapter +
          ": " +
          escHtml(bm.title) +
          "</strong>" +
          "<span>Lưu lúc " +
          escHtml(bm.savedAt || "") +
          "</span>" +
          "</a>" +
          '<button type="button" class="btn btn-outline btn-sm" data-del-bm="' +
          idx +
          '">Xóa</button>' +
          "</div>"
        );
      })
      .join("");
  }

  function isChapterBookmarked(slug, chNum) {
    return state.bookmarks.some(
      (b) => (b.novelSlug || DEFAULT_SLUG) === slug && b.chapter === chNum
    );
  }

  function toggleBookmark(novel, ch) {
    const exists = isChapterBookmarked(novel.slug, ch.num);
    if (exists) {
      state.bookmarks = state.bookmarks.filter(
        (b) => !((b.novelSlug || DEFAULT_SLUG) === novel.slug && b.chapter === ch.num)
      );
    } else {
      const now = new Date();
      const stamp =
        String(now.getHours()).padStart(2, "0") +
        ":" +
        String(now.getMinutes()).padStart(2, "0") +
        " " +
        now.getDate() +
        "/" +
        (now.getMonth() + 1);
      state.bookmarks.push({
        novelSlug: novel.slug,
        chapter: ch.num,
        title: ch.title,
        savedAt: stamp
      });
    }
    saveState();
    updateHeaderLinks();
    renderBookmarksDrawer();
    const bmBtn = document.getElementById("btn-chapter-bookmark");
    const railBm = document.getElementById("rail-bookmark");
    const active = isChapterBookmarked(novel.slug, ch.num);
    if (bmBtn) {
      bmBtn.textContent = active ? "Đã Đánh Dấu" : "Đánh Dấu Trang";
      bmBtn.classList.toggle("active", active);
    }
    if (railBm) railBm.classList.toggle("active", active);
  }

  function renderPartListMarkup(novel, volFilter, partFilter, queryText) {
    const partsMap = getPartsLookup(novel);
    const prog = getProgress(novel.slug);
    const q = normalizeVi(queryText || "");
    const effectiveVol = q || partFilter ? volFilter : volFilter || 1;
    const byPart = {};

    novel.chapters.forEach((ch) => {
      if (effectiveVol && ch.volume !== effectiveVol) return;
      if (partFilter && ch.part !== partFilter) return;
      if (q) {
        const hay = normalizeVi("Chuong " + ch.num + " " + ch.title);
        if (!hay.includes(q)) return;
      }
      if (!byPart[ch.part]) byPart[ch.part] = [];
      byPart[ch.part].push(ch);
    });

    const partKeys = Object.keys(byPart)
      .map(Number)
      .sort((a, b) => a - b);
    if (partKeys.length === 0) {
      return '<div class="search-empty">Không tìm thấy chương nào khớp với bộ lọc hiện tại.</div>';
    }

    return partKeys
      .map((pNum) => {
        const pMeta = partsMap[pNum] || { num: pNum, volume: 1, title: "", note: "" };
        const itemsHtml = byPart[pNum]
          .map((ch) => {
            const cls = ["chapter-item"];
            if (prog.readChapters.includes(ch.num)) cls.push("is-read");
            if (prog.lastChapter === ch.num) cls.push("is-current");
            return (
              '<a href="#/doc/' +
              novel.slug +
              "/" +
              ch.num +
              '" class="' +
              cls.join(" ") +
              '">' +
              '<span class="ch-left">' +
              '<span class="ch-num">Ch.' +
              ch.num +
              "</span>" +
              '<span class="ch-name">' +
              escHtml(ch.title) +
              "</span>" +
              "</span>" +
              '<span class="ch-meta">' +
              (prog.readChapters.includes(ch.num) ? "✓ · " : "") +
              ch.words.toLocaleString("vi-VN") +
              " từ</span>" +
              "</a>"
            );
          })
          .join("");
        return (
          '<section class="part-group">' +
          '<div class="part-group-head">' +
          "<h4>Quyển " +
          pMeta.volume +
          " · Phần " +
          String(pNum).padStart(2, "0") +
          " (" +
          escHtml(pMeta.range || "") +
          "): " +
          escHtml(pMeta.title) +
          "</h4>" +
          '<span class="part-group-note">' +
          escHtml(pMeta.note || "") +
          "</span>" +
          "</div>" +
          '<div class="chapter-grid">' +
          itemsHtml +
          "</div>" +
          "</section>"
        );
      })
      .join("");
  }

  function renderVolumeAndPartPills(novel, volFilter, partFilter, attrVol, attrPart) {
    const volPills =
      '<div class="vol-pills">' +
      novel.volumes
        .map(
          (v) =>
            '<button type="button" class="vol-pill ' +
            (volFilter === v.num ? "active" : "") +
            '" ' +
            attrVol +
            '="' +
            v.num +
            '">' +
            escHtml(v.shortTitle) +
            " (" +
            escHtml(v.range) +
            ")</button>"
        )
        .join("") +
      "</div>";

    const visibleParts = novel.parts.filter((p) => !volFilter || p.volume === volFilter);
    const partPills =
      '<div class="part-pills">' +
      '<button type="button" class="part-pill ' +
      (partFilter === 0 ? "active" : "") +
      '" ' +
      attrPart +
      '="0">Mọi Phần (Q.' +
      (volFilter || 1) +
      ")</button>" +
      visibleParts
        .map(
          (p) =>
            '<button type="button" class="part-pill ' +
            (partFilter === p.num ? "active" : "") +
            '" ' +
            attrPart +
            '="' +
            p.num +
            '">P.' +
            String(p.num).padStart(2, "0") +
            "</button>"
        )
        .join("") +
      "</div>";

    return volPills + partPills;
  }

  function renderGlossaryCards(novel, list, queryText, limitCount) {
    const q = normalizeVi(queryText || "");
    const filtered = (list || []).filter((g) => {
      if (!q) return true;
      return normalizeVi(g.title + " " + g.bodyText).includes(q);
    });
    if (filtered.length === 0) {
      return '<div class="search-empty">Không có mục chú giải nào khớp từ khóa.</div>';
    }
    const cap = limitCount || 80;
    const shown = filtered.slice(0, cap);
    const cardsHtml = shown
      .map((g) => {
        return (
          '<article class="glossary-card">' +
          '<div class="glossary-card-head">' +
          "<h4>" +
          escHtml(g.title) +
          "</h4>" +
          '<a href="#/doc/' +
          novel.slug +
          "/" +
          g.chapterNum +
          '" class="glossary-ch-link">Ch.' +
          g.chapterNum +
          " →</a>" +
          "</div>" +
          '<div class="glossary-card-body">' +
          g.bodyHtml +
          "</div>" +
          "</article>"
        );
      })
      .join("");

    const moreHtml =
      filtered.length > shown.length
        ? '<div class="load-more-wrap"><button type="button" class="btn btn-outline" data-gl-more="' +
          (cap + 80) +
          '">Xem thêm chú giải (' +
          shown.length +
          "/" +
          filtered.length +
          ")</button></div>"
        : "";

    return '<div class="glossary-grid">' + cardsHtml + "</div>" + moreHtml;
  }

  function renderBookCardHtml(novel, isHero) {
    const m = novel.meta;
    const prog = getProgress(novel.slug);
    const resumeCh = Math.min(prog.lastChapter || 1, m.totalChapters);
    const hasProgress = prog.readChapters.length > 0 || resumeCh > 1;
    const latestSix = novel.chapters.slice(-6).reverse();

    const latestLinksHtml = latestSix
      .map(
        (c) =>
          '<a href="#/doc/' +
          novel.slug +
          "/" +
          c.num +
          '" class="latest-ch-link">' +
          "<strong>Ch." +
          c.num +
          "</strong>" +
          '<span class="latest-ch-title">' +
          escHtml(c.title) +
          "</span>" +
          '<span class="ch-meta">' +
          c.words.toLocaleString("vi-VN") +
          " từ</span>" +
          "</a>"
      )
      .join("");

    const ribbonCls = novel.isCompleted ? "debut-ribbon is-complete" : "debut-ribbon";

    return (
      '<section class="book-card">' +
      '<div class="book-cover-wrap"><a href="#/truyen/' +
      novel.slug +
      '"><img src="' +
      escHtml(novel.cover) +
      '" alt="Bìa ' +
      escHtml(novel.title) +
      '" class="book-cover"></a></div>' +
      "<div>" +
      '<span class="' +
      ribbonCls +
      '">' +
      escHtml(novel.orderLabel) +
      " · " +
      escHtml(novel.statusLabel) +
      "</span>" +
      (isHero
        ? '<h2 class="book-title"><a href="#/truyen/' +
          novel.slug +
          '">' +
          escHtml(novel.title) +
          "</a></h2>"
        : '<h3 class="book-title" style="font-size:26px"><a href="#/truyen/' +
          novel.slug +
          '">' +
          escHtml(novel.title) +
          "</a></h3>") +
      '<p class="book-subtitle">' +
      escHtml(novel.subtitle) +
      "</p>" +
      '<div class="book-tags">' +
      '<span class="tag-pill">Nhân vật chính: ' +
      escHtml(novel.protagonist) +
      "</span>" +
      '<span class="tag-pill">Đồng hành: ' +
      escHtml(novel.heroine) +
      "</span>" +
      '<span class="tag-pill">' +
      m.totalWords.toLocaleString("vi-VN") +
      " từ</span>" +
      '<span class="tag-pill">' +
      m.totalGlossary.toLocaleString("vi-VN") +
      " Chú Giải</span>" +
      "</div>" +
      '<div class="book-actions">' +
      '<a href="#/doc/' +
      novel.slug +
      "/" +
      resumeCh +
      '" class="btn btn-primary">' +
      (hasProgress ? "Đọc Tiếp Chương " + resumeCh : "Đọc Từ Chương 1") +
      "</a>" +
      '<a href="#/truyen/' +
      novel.slug +
      '" class="btn btn-outline">Chi Tiết &amp; ' +
      m.totalVolumes +
      " Quyển</a>" +
      '<a href="#/muc-luc/' +
      novel.slug +
      '" class="btn btn-outline">Mục Lục ' +
      m.totalChapters.toLocaleString("vi-VN") +
      " Ch.</a>" +
      '<button type="button" class="btn btn-outline" data-open-chatbot="' +
      escHtml(novel.slug) +
      '">Hỏi Thiên Đạo</button>' +
      "</div>" +
      '<div class="latest-ch-grid">' +
      latestLinksHtml +
      "</div>" +
      "</div>" +
      "</section>"
    );
  }

  /* VIEW 0: PORTAL HOME (#/) — Trang Chủ Giới Thiệu Các Sản Phẩm */
  function renderPortalHome() {
    setActiveNav("portal");
    currentNovelSlug = null;
    currentChapterNum = null;
    readProgressEl.style.width = "0%";
    document.title = "Thánh Linh Thư Viện — Cổng Đọc & Tra Cứu Tiểu Thuyết Tiên Hiệp";

    const st = CATALOG.site;
    const tttl = getNovel("truyen-ky-thanh-linh");
    const hoangTo = getNovel("hoang-to");
    const upcoming = CATALOG.upcomingNovels || [];

    const postersHtml = upcoming
      .map(
        (u) =>
          '<article class="poster-card">' +
          '<a href="#/sap-ra-mat/' +
          escHtml(u.slug) +
          '"><img src="' +
          escHtml(u.poster) +
          '" alt="Poster dự án ' +
          escHtml(u.title) +
          '" class="poster-thumb"></a>' +
          "<div>" +
          '<span class="poster-meta-tag">' +
          escHtml(u.order) +
          " · " +
          escHtml(u.statusLabel) +
          "</span>" +
          '<h3><a href="#/sap-ra-mat/' +
          escHtml(u.slug) +
          '">' +
          escHtml(u.title) +
          "</a></h3>" +
          '<p class="poster-sub">' +
          escHtml(u.subtitle) +
          "</p>" +
          '<div class="poster-facts">' +
          '<span class="tag-pill">Nhân vật chính: ' +
          escHtml(u.protagonist) +
          "</span>" +
          '<span class="tag-pill">~' +
          u.plannedChapters.toLocaleString("vi-VN") +
          " chương</span>" +
          '<span class="tag-pill">' +
          escHtml(u.scopeLabel) +
          "</span>" +
          "</div>" +
          '<p class="poster-desc">' +
          escHtml(u.tagline) +
          "</p>" +
          '<div class="product-card-actions">' +
          '<a href="#/sap-ra-mat/' +
          escHtml(u.slug) +
          '" class="btn btn-outline btn-sm">Xem Tiết Lộ Dự Án →</a>' +
          '<button type="button" class="btn btn-outline btn-sm" data-open-chatbot="' +
          escHtml(u.slug) +
          '">Hỏi Thiên Đạo về Tổ Long</button>' +
          "</div>" +
          "</div>" +
          "</article>"
      )
      .join("");

    appRoot.innerHTML =
      '<section class="portal-masthead">' +
      '<div class="portal-masthead-copy">' +
      "<h1>Thánh Linh Thư Viện</h1>" +
      "<p>Hệ sinh thái đọc, nghe giọng nói và tra cứu toàn bộ Đại Vũ Trụ Tiên Hiệp Thuần Việt — kết nối chặt chẽ các vị diện từ Phàm Trần, Thánh Linh Tiên Vực đến Thái Sơ Hoang Giới và Kỷ Nguyên Tổ Long.</p>" +
      '<div class="portal-hero-actions">' +
      '<a href="#/kho-truyen" class="btn btn-primary">Khám Phá Kho Truyện (' +
      st.totalWorksInUniverse +
      " Tác Phẩm) →</a>" +
      '<button type="button" class="btn btn-outline" data-open-chatbot="truyen-ky-thanh-linh">Hỏi Chatbot Thiên Đạo Thánh Linh</button>' +
      "</div>" +
      "</div>" +
      '<div class="portal-masthead-stats">' +
      '<div class="portal-stat-box"><strong>' +
      st.totalChapters.toLocaleString("vi-VN") +
      "</strong><span>Chương đã đăng</span></div>" +
      '<div class="portal-stat-box"><strong>' +
      (st.totalWords / 1000000).toFixed(2).replace(".", ",") +
      " Tr</strong><span>Tổng số từ</span></div>" +
      '<div class="portal-stat-box"><strong>' +
      st.totalWorksInUniverse +
      " Bộ Truyện</strong><span>Cùng 1 Đại Vũ Trụ</span></div>" +
      "</div>" +
      "</section>" +
      '<div class="section-heading"><h2>Các Sản Phẩm Của Thánh Linh Thư Viện</h2><span>Nền tảng đọc · Nghe · Tra cứu chuyên sâu</span></div>' +
      '<section class="product-showcase-grid">' +
      '<article class="product-card">' +
      '<span class="product-badge">Sản Phẩm 01 · Thư Viện Truyện</span>' +
      "<h3>Kho Tiểu Thuyết Đại Vũ Trụ</h3>" +
      "<p>Ba trường thiên Tiên Hiệp thuần Việt 100%: <strong>Truyền Kỳ Thánh Linh</strong> (trọn bộ 2.000 chương), <strong>Hoang Tổ</strong> (500/1.500 chương) và dự án tiền truyện <strong>Tổ Long</strong> (~1.800 chương).</p>" +
      '<div class="product-card-actions">' +
      '<a href="#/kho-truyen" class="btn btn-primary btn-sm">Mở Kho Truyện →</a>' +
      '<a href="#/doc/truyen-ky-thanh-linh/1" class="btn btn-outline btn-sm">Đọc Ngay</a>' +
      "</div>" +
      "</article>" +
      '<article class="product-card">' +
      '<span class="product-badge">Sản Phẩm 02 · Giải Đáp Nhân Vật</span>' +
      "<h3>Chatbot Thiên Đạo Thánh Linh</h3>" +
      "<p>Chọn bộ truyện và hỏi bất kỳ nhân vật nào — từ nhân vật chính, cố nhân, phản diện đến nhân vật phụ hay khách qua đường — xem thông tin, hành trình, kết cục (có chế độ ẩn tiết lộ) và nhảy thẳng tới chương.</p>" +
      '<div class="product-card-actions">' +
      '<button type="button" class="btn btn-primary btn-sm" data-open-chatbot="truyen-ky-thanh-linh">Mở Thiên Đạo Ngay</button>' +
      '<button type="button" class="btn btn-outline btn-sm" data-open-chatbot="hoang-to" data-chat-ask="Không Minh">Hỏi Không Minh</button>' +
      "</div>" +
      "</article>" +
      '<article class="product-card">' +
      '<span class="product-badge">Sản Phẩm 03 · Nghe Giọng Nói</span>' +
      "<h3>Trình Đọc Giọng Nói Rảnh Tay</h3>" +
      "<p>Nghe đọc từng đoạn văn tiếng Việt ngay trong trang đọc chương, tự động chuyển chương kế tiếp, tùy chỉnh tốc độ, cao độ, bỏ qua khung chú giải và hẹn giờ tắt tiếng.</p>" +
      '<div class="product-card-actions">' +
      '<a href="#/doc/truyen-ky-thanh-linh/1" class="btn btn-outline btn-sm">Vào Trang Đọc &amp; Nghe →</a>' +
      "</div>" +
      "</article>" +
      '<article class="product-card">' +
      '<span class="product-badge">Sản Phẩm 04 · Bách Khoa Tam Giới</span>' +
      "<h3>Bách Khoa · Quy Tắc &amp; Chú Giải</h3>" +
      "<p>Hệ thống 8 tập thiết lập gốc (00–07), quy tắc phân tầng Tam Giới (Hạ Giới, Thiên Lâm Thành, Thượng Giới bậc 8–9), thất giai phục trang và hơn 2.500 mục chú giải đan xen trong truyện.</p>" +
      '<div class="product-card-actions">' +
      '<a href="#/thu-vien/00" class="btn btn-outline btn-sm">Mở Bách Khoa 00–07 →</a>' +
      '<a href="#/chu-giai/truyen-ky-thanh-linh" class="btn btn-outline btn-sm">Từ Điển Chú Giải</a>' +
      "</div>" +
      "</article>" +
      "</section>" +
      '<div class="section-heading"><h2>Tác Phẩm Tiêu Biểu · Bộ Đầu Tay Hoàn Thành</h2><a href="#/kho-truyen">Xem toàn bộ Kho Truyện →</a></div>' +
      renderBookCardHtml(tttl, true) +
      '<div class="section-heading"><h2>Tác Phẩm Đang Phát Hành · Khởi Nguồn Hoang Phẩm</h2><a href="#/truyen/hoang-to">Mở trang truyện Hoang Tổ →</a></div>' +
      renderBookCardHtml(hoangTo, false) +
      '<div class="section-heading"><h2>Dự Án Sắp Ra Mắt · Kỷ Nguyên Thái Cổ</h2><a href="#/sap-ra-mat/to-long">Xem chi tiết Tổ Long →</a></div>' +
      '<section class="poster-grid ' +
      (upcoming.length === 1 ? "is-single" : "") +
      '">' +
      postersHtml +
      "</section>" +
      '<div class="section-heading"><h2>Bản Đồ Liên Kết Vũ Trụ Thánh Linh</h2><span>Ba tác phẩm · Một mạch cội nguồn</span></div>' +
      '<section class="universe-grid">' +
      '<article class="universe-node is-current">' +
      '<div class="universe-era">Vị Diện Lớn Hơn · 500 Chương Đã Đăng</div>' +
      "<h4>Hoang Tổ (Không Minh)</h4>" +
      "<p>Thiên kiêu chi tử đẹp nhất cả ba bộ truyện, giữ diện mạo thanh niên tuấn tú chưa ngoài 20 tuổi suốt tới đỉnh cao, đạp thiên từ Hỗn Độn thập tử nhất sinh để khai sáng công pháp, võ kỹ bậc Hoang Phẩm.</p>" +
      '<a href="#/doc/hoang-to/1" class="glossary-ch-link">Đọc Hoang Tổ ngay (500 Ch.) →</a>' +
      "</article>" +
      '<article class="universe-node">' +
      '<div class="universe-era">Kỷ Nguyên Trước · Thái Cổ</div>' +
      "<h4>Tổ Long (Ngao Thương Khung)</h4>" +
      "<p>Chung vị diện và vũ trụ với Vương Chiêu Quân nhưng thuộc Kỷ Nguyên Thái Cổ trước trận đại kiếp Thánh Linh Đạo Thụ — truyền kỳ về vị Tổ Long thời Vương Chiêu Quân (~1.800 chương).</p>" +
      '<a href="#/sap-ra-mat/to-long" class="glossary-ch-link">Xem hồ sơ Tổ Long →</a>' +
      "</article>" +
      '<article class="universe-node is-current">' +
      '<div class="universe-era">Kỷ Nguyên Hiện Tại · Hoàn Thành 2.000 Chương</div>' +
      "<h4>Truyền Kỳ Thánh Linh (Vương Chiêu Quân)</h4>" +
      "<p>Tác phẩm đầu tay hoàn chỉnh 20 Quyển: đi theo quy tắc Tam Giới nghiêm ngặt cùng thất giai phục trang từ Làng Hoa Thánh qua Thượng Giới, Tiên Giới tới Tâm Đạo Thụ chứng Tiên Đế, kết duyên cùng Tô Tiểu Mạch bước qua Quy Khư Chi Môn.</p>" +
      '<a href="#/doc/truyen-ky-thanh-linh/1" class="glossary-ch-link">Đọc Truyền Kỳ Thánh Linh (2.000 Ch.) →</a>' +
      "</article>" +
      "</section>" +
      '<div class="section-heading"><h2>Kho Tư Liệu &amp; Bách Khoa Tiên Vực</h2><span>Tra cứu hệ thống tu luyện</span></div>' +
      '<section class="vault-grid">' +
      '<a href="#/chu-giai/truyen-ky-thanh-linh" class="vault-card">' +
      "<h4>Từ Điển Chú Giải (" +
      st.totalGlossary.toLocaleString("vi-VN") +
      " Mục)</h4>" +
      "<p>Tra cứu trọn bộ Chú Giải Tiên Vực và Chú Giải Hoang Đạo lồng ghép xuyên suốt 2.500 chương truyện.</p>" +
      "</a>" +
      '<a href="#/dai-cuong/truyen-ky-thanh-linh" class="vault-card">' +
      "<h4>Đại Cương Cả Hai Bộ Truyện</h4>" +
      "<p>Dàn ý trọn bộ 20 Quyển Truyền Kỳ Thánh Linh (2.000 chương) và 15 Quyển Hoang Tổ (500 chương đầu chi tiết).</p>" +
      "</a>" +
      '<a href="#/thu-vien/00" class="vault-card">' +
      "<h4>Bách Khoa &amp; Quy Tắc (Tập 00–07)</h4>" +
      "<p>Tài liệu gốc về 78 cảnh giới, quy tắc phân tầng Tam Giới, thất giai phục trang, Thập Tam Thủy Tổ và Bát Đại Gia Tộc.</p>" +
      "</a>" +
      "</section>";
  }

  /* VIEW 0B: KHO TRUYỆN (#/kho-truyen) */
  function renderLibraryPage() {
    setActiveNav("library");
    currentNovelSlug = null;
    currentChapterNum = null;
    readProgressEl.style.width = "0%";
    document.title = "Kho Truyện — Thánh Linh Thư Viện";

    const st = CATALOG.site;
    const tttl = getNovel("truyen-ky-thanh-linh");
    const hoangTo = getNovel("hoang-to");
    const upcoming = CATALOG.upcomingNovels || [];

    const showCompleted = libraryFilter === "all" || libraryFilter === "completed";
    const showOngoing = libraryFilter === "all" || libraryFilter === "ongoing";
    const showUpcoming = libraryFilter === "all" || libraryFilter === "upcoming";

    const postersHtml = upcoming
      .map(
        (u) =>
          '<article class="poster-card">' +
          '<a href="#/sap-ra-mat/' +
          escHtml(u.slug) +
          '"><img src="' +
          escHtml(u.poster) +
          '" alt="Poster dự án ' +
          escHtml(u.title) +
          '" class="poster-thumb"></a>' +
          "<div>" +
          '<span class="poster-meta-tag">' +
          escHtml(u.order) +
          " · " +
          escHtml(u.statusLabel) +
          "</span>" +
          '<h3><a href="#/sap-ra-mat/' +
          escHtml(u.slug) +
          '">' +
          escHtml(u.title) +
          "</a></h3>" +
          '<p class="poster-sub">' +
          escHtml(u.subtitle) +
          "</p>" +
          '<div class="poster-facts">' +
          '<span class="tag-pill">Nhân vật chính: ' +
          escHtml(u.protagonist) +
          "</span>" +
          '<span class="tag-pill">~' +
          u.plannedChapters.toLocaleString("vi-VN") +
          " chương</span>" +
          '<span class="tag-pill">' +
          escHtml(u.scopeLabel) +
          "</span>" +
          "</div>" +
          '<p class="poster-desc">' +
          escHtml(u.tagline) +
          "</p>" +
          '<div class="product-card-actions">' +
          '<a href="#/sap-ra-mat/' +
          escHtml(u.slug) +
          '" class="btn btn-outline btn-sm">Xem Tiết Lộ Dự Án →</a>' +
          '<button type="button" class="btn btn-outline btn-sm" data-open-chatbot="' +
          escHtml(u.slug) +
          '">Hỏi Thiên Đạo</button>' +
          "</div>" +
          "</div>" +
          "</article>"
      )
      .join("");

    const filterBtn = (key, label) =>
      '<button type="button" class="btn btn-outline btn-sm ' +
      (libraryFilter === key ? "active" : "") +
      '" data-library-filter="' +
      key +
      '">' +
      label +
      "</button>";

    appRoot.innerHTML =
      '<div class="breadcrumb"><a href="#/">Trang Chủ</a><span>›</span><strong>Kho Truyện Đại Vũ Trụ</strong></div>' +
      '<section class="portal-masthead" style="margin-bottom:20px">' +
      '<div class="portal-masthead-copy">' +
      "<h1>Kho Truyện Thánh Linh Thư Viện</h1>" +
      "<p>Toàn bộ các tác phẩm thuộc Đại Vũ Trụ Thánh Linh (" +
      st.totalChapters.toLocaleString("vi-VN") +
      " chương đã xuất bản). Mỗi bộ truyện đều có trang chi tiết, mục lục từng quyển, từ điển chú giải và tra cứu nhân vật bằng Thiên Đạo Thánh Linh.</p>" +
      "</div>" +
      "</section>" +
      '<div class="library-filter-bar" role="group" aria-label="Lọc trạng thái truyện">' +
      filterBtn("all", "Tất Cả (3 Bộ)") +
      filterBtn("completed", "Đã Hoàn Thành (1)") +
      filterBtn("ongoing", "Đang Phát Hành (1)") +
      filterBtn("upcoming", "Sắp Ra Mắt (1)") +
      "</div>" +
      (showCompleted
        ? '<div class="section-heading"><h2>Đã Hoàn Thành · 2.000 Chương</h2><a href="#/truyen/truyen-ky-thanh-linh">Mở trang Truyền Kỳ Thánh Linh →</a></div>' +
          renderBookCardHtml(tttl, true)
        : "") +
      (showOngoing
        ? '<div class="section-heading"><h2>Đang Phát Hành · 500/1.500 Chương</h2><a href="#/truyen/hoang-to">Mở trang Hoang Tổ →</a></div>' +
          renderBookCardHtml(hoangTo, false)
        : "") +
      (showUpcoming
        ? '<div class="section-heading"><h2>Dự Án Tiền Truyện Sắp Ra Mắt</h2><a href="#/sap-ra-mat/to-long">Mở hồ sơ Tổ Long →</a></div>' +
          '<section class="poster-grid is-single">' +
          postersHtml +
          "</section>"
        : "");
  }

  /* VIEW 1: Novel Detail Page (#/truyen/<slug>) */
  function renderNovelHome(slug) {
    const novel = getNovel(slug || DEFAULT_SLUG);
    state.activeNovel = novel.slug;
    saveState();
    updateHeaderLinks();

    setActiveNav("novel-" + novel.slug);
    currentNovelSlug = novel.slug;
    currentChapterNum = null;
    readProgressEl.style.width = "0%";
    document.title = novel.title + " (" + novel.meta.totalChapters + " Chương) — Thánh Linh Thư Viện";

    const m = novel.meta;
    const prog = getProgress(novel.slug);
    const resumeCh = Math.min(prog.lastChapter || 1, m.totalChapters);
    const hasProgress = prog.readChapters.length > 0 || resumeCh > 1;
    const resumeObj = novel.chapters.find((c) => c.num === resumeCh) || novel.chapters[0];
    if (homeVolumeFilter > novel.volumes.length || homeVolumeFilter < 1) {
      homeVolumeFilter = 1;
      homePartFilter = 0;
    }

    let tabBody = "";
    if (homeActiveTab === "intro") {
      const volBlocks = novel.volumes
        .map((v) => {
          const arcsHtml = novel.parts
            .filter((p) => p.volume === v.num)
            .map((p) => {
              const firstCh = (p.num - 1) * 10 + 1;
              return (
                '<li><a href="#/doc/' +
                novel.slug +
                "/" +
                firstCh +
                '"><strong>Phần ' +
                String(p.num).padStart(2, "0") +
                ": " +
                escHtml(p.title) +
                '</strong><span class="arc-range">Ch. ' +
                firstCh +
                "–" +
                (firstCh + 9) +
                "</span></a></li>"
              );
            })
            .join("");
          return (
            '<div class="side-box" style="margin-bottom:16px">' +
            "<h3>" +
            escHtml(v.shortTitle) +
            ": " +
            escHtml(v.range) +
            "</h3>" +
            '<p class="muted-text" style="margin:0 0 10px">' +
            escHtml(v.title) +
            " (" +
            v.words.toLocaleString("vi-VN") +
            " từ)</p>" +
            '<ul class="arc-summary-list">' +
            arcsHtml +
            "</ul>" +
            "</div>"
          );
        })
        .join("");

      tabBody =
        '<div class="intro-grid">' +
        '<div class="intro-prose">' +
        "<h3>Lời Tựa</h3>" +
        (novel.prefaceHtml || "") +
        "<h3>Toàn Cảnh Hành Trình</h3>" +
        (novel.synopsisHtml || "") +
        "</div>" +
        "<div>" +
        volBlocks +
        "</div>" +
        "</div>";
    } else if (homeActiveTab === "chapters") {
      tabBody =
        '<div class="toc-controls">' +
        '<input type="search" class="toc-filter-input" id="home-ch-filter" placeholder="Tìm số chương hoặc tiêu đề (trên tất cả quyển)..." value="' +
        escHtml(homeChapterQuery) +
        '">' +
        '<a href="#/muc-luc/' +
        novel.slug +
        '" class="btn btn-outline btn-sm">Mở Trang Mục Lục Riêng →</a>' +
        "</div>" +
        renderVolumeAndPartPills(novel, homeVolumeFilter, homePartFilter, "data-vol-filter", "data-part-filter") +
        '<div id="home-chapter-list">' +
        renderPartListMarkup(novel, homeVolumeFilter, homePartFilter, homeChapterQuery) +
        "</div>";
    } else {
      tabBody =
        '<div class="toc-controls">' +
        '<input type="search" class="toc-filter-input" id="home-gl-filter" placeholder="Lọc chú giải..." value="' +
        escHtml(homeGlossaryQuery) +
        '">' +
        '<a href="#/chu-giai/' +
        novel.slug +
        '" class="btn btn-outline btn-sm">Mở Từ Điển Chú Giải Riêng →</a>' +
        "</div>" +
        '<div id="home-glossary-list"><div class="reader-loading">Đang nạp từ điển Chú Giải...</div></div>';
    }

    appRoot.innerHTML =
      '<div class="breadcrumb"><a href="#/">Trang Chủ</a> <span>›</span> <span>' +
      escHtml(novel.title) +
      "</span></div>" +
      '<section class="book-card">' +
      '<div class="book-cover-wrap"><img src="' +
      escHtml(novel.cover) +
      '" alt="Bìa sách ' +
      escHtml(novel.title) +
      '" class="book-cover"></div>' +
      "<div>" +
      '<div class="book-eyebrow">' +
      escHtml(novel.orderLabel) +
      " · Dự Kiến " +
      m.plannedChapters.toLocaleString("vi-VN") +
      " Chương</div>" +
      '<h1 class="book-title">' +
      escHtml(novel.title) +
      "</h1>" +
      '<p class="book-subtitle">' +
      escHtml(novel.subtitle) +
      "</p>" +
      '<div class="book-tags">' +
      '<span class="tag-pill">Nhân vật chính: ' +
      escHtml(novel.protagonist) +
      "</span>" +
      '<span class="tag-pill">Đồng hành: ' +
      escHtml(novel.heroine) +
      "</span>" +
      (novel.tags || []).map((t) => '<span class="tag-pill">' + escHtml(t) + "</span>").join("") +
      "</div>" +
      '<div class="book-stats">' +
      '<div class="stat-cell"><strong>' +
      m.totalChapters.toLocaleString("vi-VN") +
      "</strong><span>Chương đã đăng</span></div>" +
      '<div class="stat-cell"><strong>' +
      m.totalWords.toLocaleString("vi-VN") +
      "</strong><span>Tổng số từ</span></div>" +
      '<div class="stat-cell"><strong>' +
      m.totalGlossary.toLocaleString("vi-VN") +
      "</strong><span>Hộp Chú Giải</span></div>" +
      '<div class="stat-cell"><strong>' +
      m.totalOuterScenes.toLocaleString("vi-VN") +
      "</strong><span>Phân cảnh ngoại cảnh</span></div>" +
      "</div>" +
      '<div class="book-actions">' +
      '<a href="#/doc/' +
      novel.slug +
      "/" +
      resumeCh +
      '" class="btn btn-primary">' +
      (hasProgress ? "Đọc Tiếp Chương " + resumeCh : "Đọc Từ Chương 1") +
      "</a>" +
      '<a href="#/muc-luc/' +
      novel.slug +
      '" class="btn btn-outline">Mục Lục ' +
      m.totalChapters.toLocaleString("vi-VN") +
      " Chương</a>" +
      '<a href="#/dai-cuong/' +
      novel.slug +
      '" class="btn btn-outline">Đại Cương Truyện</a>' +
      '<a href="#/thu-vien/00" class="btn btn-outline">Thư Viện 00–07</a>' +
      "</div>" +
      '<p class="read-progress-note">' +
      (hasProgress
        ? "Tiến độ hiện tại: đã đánh dấu đọc <strong>" +
          prog.readChapters.length +
          "/" +
          m.totalChapters +
          "</strong> chương · Đang dừng tại <strong>Chương " +
          resumeObj.num +
          ": " +
          escHtml(resumeObj.title) +
          "</strong>."
        : "Bắt đầu từ Chương 1: " + escHtml(novel.chapters[0].title) + ".") +
      "</p>" +
      "</div>" +
      "</section>" +
      '<section class="book-tabs-wrap">' +
      '<div class="tabs-bar">' +
      '<button type="button" class="tab-btn ' +
      (homeActiveTab === "intro" ? "active" : "") +
      '" data-home-tab="intro">Giới Thiệu &amp; ' +
      m.totalVolumes +
      " Quyển</button>" +
      '<button type="button" class="tab-btn ' +
      (homeActiveTab === "chapters" ? "active" : "") +
      '" data-home-tab="chapters">Danh Sách Chương (' +
      m.totalChapters.toLocaleString("vi-VN") +
      ")</button>" +
      '<button type="button" class="tab-btn ' +
      (homeActiveTab === "glossary" ? "active" : "") +
      '" data-home-tab="glossary">Từ Điển Chú Giải (' +
      m.totalGlossary.toLocaleString("vi-VN") +
      ")</button>" +
      "</div>" +
      '<div class="tab-panel">' +
      tabBody +
      "</div>" +
      "</section>";

    document.querySelectorAll("[data-home-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        homeActiveTab = btn.dataset.homeTab;
        renderNovelHome(novel.slug);
      });
    });

    document.querySelectorAll("[data-vol-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        homeVolumeFilter = Number(btn.dataset.volFilter);
        homePartFilter = 0;
        renderNovelHome(novel.slug);
      });
    });

    document.querySelectorAll("[data-part-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        homePartFilter = Number(btn.dataset.partFilter);
        renderNovelHome(novel.slug);
      });
    });

    const chFilter = document.getElementById("home-ch-filter");
    if (chFilter) {
      chFilter.addEventListener("input", (e) => {
        homeChapterQuery = e.target.value;
        document.getElementById("home-chapter-list").innerHTML = renderPartListMarkup(
          novel,
          homeVolumeFilter,
          homePartFilter,
          homeChapterQuery
        );
      });
    }

    if (homeActiveTab === "glossary") {
      let glCap = 80;
      const drawGlossary = (list) => {
        const container = document.getElementById("home-glossary-list");
        if (!container) return;
        container.innerHTML = renderGlossaryCards(novel, list, homeGlossaryQuery, glCap);
        const moreBtn = container.querySelector("[data-gl-more]");
        if (moreBtn) {
          moreBtn.addEventListener("click", () => {
            glCap = Number(moreBtn.dataset.glMore);
            drawGlossary(list);
          });
        }
      };

      ensureGlossaryLoaded(novel.slug)
        .then((list) => {
          drawGlossary(list);
          const glFilter = document.getElementById("home-gl-filter");
          if (glFilter) {
            glFilter.addEventListener("input", (e) => {
              homeGlossaryQuery = e.target.value;
              glCap = 80;
              drawGlossary(list);
            });
          }
        })
        .catch((err) => {
          const container = document.getElementById("home-glossary-list");
          if (container) {
            container.innerHTML = '<div class="search-empty">' + escHtml(err.message) + "</div>";
          }
        });
    }
  }

  /* VIEW: Upcoming Novels Showcase (#/sap-ra-mat & #/sap-ra-mat/<slug>) */
  function renderUpcomingList() {
    setActiveNav("upcoming");
    currentNovelSlug = null;
    currentChapterNum = null;
    readProgressEl.style.width = "0%";
    document.title = "Dự Án Sắp Ra Mắt — Thánh Linh Thư Viện";

    const upcoming = CATALOG.upcomingNovels || [];
    const cardsHtml = upcoming
      .map(
        (u) =>
          '<article class="poster-card">' +
          '<a href="#/sap-ra-mat/' +
          escHtml(u.slug) +
          '"><img src="' +
          escHtml(u.poster) +
          '" alt="' +
          escHtml(u.title) +
          '" class="poster-thumb"></a>' +
          "<div>" +
          '<span class="poster-meta-tag">' +
          escHtml(u.order) +
          " · " +
          escHtml(u.statusLabel) +
          "</span>" +
          '<h3><a href="#/sap-ra-mat/' +
          escHtml(u.slug) +
          '">' +
          escHtml(u.title) +
          "</a></h3>" +
          '<p class="poster-sub">' +
          escHtml(u.subtitle) +
          "</p>" +
          '<div class="poster-facts">' +
          '<span class="tag-pill">Nhân vật chính: ' +
          escHtml(u.protagonist) +
          "</span>" +
          '<span class="tag-pill">~' +
          u.plannedChapters.toLocaleString("vi-VN") +
          " chương</span>" +
          '<span class="tag-pill">' +
          escHtml(u.scopeLabel) +
          "</span>" +
          "</div>" +
          '<p class="poster-desc">' +
          escHtml(u.tagline) +
          "</p>" +
          '<a href="#/sap-ra-mat/' +
          escHtml(u.slug) +
          '" class="btn btn-primary btn-sm">Mở Trang Tiết Lộ Chi Tiết →</a>' +
          "</div>" +
          "</article>"
      )
      .join("");

    appRoot.innerHTML =
      '<div class="breadcrumb"><a href="#/">Trang Chủ</a> <span>›</span> <span>Dự Án Sắp Ra Mắt</span></div>' +
      '<div class="doc-paper" style="margin-bottom:20px">' +
      '<h1 style="margin:0 0 8px;font-family:Lora,serif;font-size:26px">Dự Án Sắp Ra Mắt Trong Đại Vũ Trụ Thánh Linh</h1>' +
      '<p class="muted-text" style="margin:0">Tiền truyện kỷ nguyên Thái Cổ đang chuẩn bị ra mắt tiếp nối <strong>Truyền Kỳ Thánh Linh</strong> (2.000 chương) và <strong>Hoang Tổ</strong> (500 chương).</p>' +
      "</div>" +
      '<div class="poster-grid ' +
      (upcoming.length === 1 ? "is-single" : "") +
      '">' +
      cardsHtml +
      "</div>";
  }

  function renderUpcomingDetail(slug) {
    if (slug === "hoang-to") {
      window.location.hash = "#/truyen/hoang-to";
      return;
    }
    setActiveNav("upcoming");
    currentNovelSlug = null;
    currentChapterNum = null;
    readProgressEl.style.width = "0%";
    const upcoming = CATALOG.upcomingNovels || [];
    const u = upcoming.find((x) => x.slug === slug);
    if (!u) return renderUpcomingList();

    document.title = u.title + " (" + u.protagonist + ") — Dự Án Sắp Ra Mắt";

    const hlHtml = u.highlights
      .map(
        (h) =>
          '<div class="spoiler-hl-row"><strong>' +
          escHtml(h.label) +
          "</strong><span>" +
          escHtml(h.value) +
          "</span></div>"
      )
      .join("");

    appRoot.innerHTML =
      '<div class="breadcrumb"><a href="#/">Trang Chủ</a> <span>›</span> <a href="#/sap-ra-mat">Sắp Ra Mắt</a> <span>›</span> <span>' +
      escHtml(u.title) +
      "</span></div>" +
      '<section class="spoiler-detail-card">' +
      '<div><img src="' +
      escHtml(u.poster) +
      '" alt="Poster ' +
      escHtml(u.title) +
      '" class="spoiler-detail-poster"></div>' +
      "<div>" +
      '<span class="debut-ribbon">' +
      escHtml(u.order) +
      " · " +
      escHtml(u.statusLabel) +
      "</span>" +
      '<h1 class="book-title">' +
      escHtml(u.title) +
      "</h1>" +
      '<p class="book-subtitle">' +
      escHtml(u.subtitle) +
      "</p>" +
      '<div class="spoiler-highlights">' +
      hlHtml +
      "</div>" +
      '<div class="doc-prose">' +
      u.summaryHtml +
      "</div>" +
      '<div class="book-actions" style="margin-top:22px">' +
      '<a href="#/doc/truyen-ky-thanh-linh/223" class="btn btn-outline">Đọc Nghịch Lân Tổ Long Tại TTTL Ch. 223 →</a>' +
      '<a href="#/truyen/truyen-ky-thanh-linh" class="btn btn-primary">Đọc Truyền Kỳ Thánh Linh (2.000 Ch.)</a>' +
      '<a href="#/truyen/hoang-to" class="btn btn-outline">Đọc Hoang Tổ (500 Ch.)</a>' +
      "</div>" +
      "</div>" +
      "</section>";
  }

  /* VIEW 2: Chapter Reader (Multi-Novel + Voice TTS) */
  function renderReader(slug, chNum) {
    const novel = getNovel(slug || DEFAULT_SLUG);
    const ch = novel.chapters.find((c) => c.num === chNum) || novel.chapters[0];
    if (!ch) return renderPortalHome();

    setActiveNav("read");
    state.activeNovel = novel.slug;
    currentNovelSlug = novel.slug;
    currentChapterNum = ch.num;

    const prog = getProgress(novel.slug);
    prog.lastChapter = ch.num;
    if (!prog.readChapters.includes(ch.num)) {
      prog.readChapters.push(ch.num);
    }
    saveState();
    updateHeaderLinks();

    const partsMap = getPartsLookup(novel);
    const pMeta = partsMap[ch.part] || { num: ch.part, volume: ch.volume, title: "" };
    const isBookmarked = isChapterBookmarked(novel.slug, ch.num);

    document.title = "Ch." + ch.num + ": " + ch.title + " — " + novel.title;

    // Dropdown: show surrounding +-120 chapters around current chapter (plus jump input if user wants far) so rendering 2,000 options stays super snappy
    const winStart = Math.max(0, ch.num - 121);
    const winEnd = Math.min(novel.chapters.length, ch.num + 120);
    const selectOpts = novel.chapters
      .slice(winStart, winEnd)
      .map(
        (c) =>
          '<option value="' +
          c.num +
          '"' +
          (c.num === ch.num ? " selected" : "") +
          ">Ch." +
          c.num +
          ": " +
          escHtml(c.title) +
          "</option>"
      )
      .join("");

    const prevHref = ch.num > 1 ? "#/doc/" + novel.slug + "/" + (ch.num - 1) : null;
    const nextHref =
      ch.num < novel.chapters.length ? "#/doc/" + novel.slug + "/" + (ch.num + 1) : null;

    const epilogueMarkup =
      ch.num === novel.chapters.length && novel.epilogueHtml
        ? '<section class="epilogue-box"><h3>Lời Khép Hiện Tại</h3>' + novel.epilogueHtml + "</section>"
        : "";

    appRoot.innerHTML =
      '<div class="breadcrumb"><a href="#/">Trang Chủ</a> <span>›</span> <a href="#/truyen/' +
      novel.slug +
      '">' +
      escHtml(novel.title) +
      '</a> <span>›</span> <a href="#/muc-luc/' +
      novel.slug +
      '">Quyển ' +
      ch.volume +
      " · Phần " +
      String(ch.part).padStart(2, "0") +
      "</a> <span>›</span> <span>Chương " +
      ch.num +
      "</span></div>" +
      '<div class="reader-shell">' +
      '<article class="reader-paper">' +
      '<div class="reader-top-bar">' +
      (prevHref
        ? '<a href="' + prevHref + '" class="btn btn-outline btn-sm">← Chương Trước</a>'
        : '<span class="btn btn-outline btn-sm" style="opacity:.45;pointer-events:none">← Đầu Truyện</span>') +
      '<select class="chapter-select" id="reader-ch-select" aria-label="Chọn nhanh chương">' +
      selectOpts +
      "</select>" +
      (nextHref
        ? '<a href="' + nextHref + '" class="btn btn-outline btn-sm">Chương Sau →</a>'
        : '<a href="#/truyen/' + novel.slug + '" class="btn btn-outline btn-sm">Về Trang Truyện →</a>') +
      "</div>" +
      '<header class="chapter-header">' +
      '<div class="chapter-kicker">' +
      escHtml(novel.title) +
      " · Quyển " +
      ch.volume +
      " · Phần " +
      String(ch.part).padStart(2, "0") +
      " — " +
      escHtml(pMeta.title) +
      "</div>" +
      '<h1 class="chapter-title">Chương ' +
      ch.num +
      ": " +
      escHtml(ch.title) +
      "</h1>" +
      '<div class="chapter-submeta">' +
      ch.words.toLocaleString("vi-VN") +
      " từ · Khoảng " +
      ch.readMins +
      " phút đọc" +
      (ch.outerScenes ? " · " + ch.outerScenes + " ngoại cảnh" : "") +
      (ch.loreCount ? " · " + ch.loreCount + " chú giải" : "") +
      "</div>" +
      '<div class="chapter-listen-wrap">' +
      '<button type="button" class="btn btn-outline btn-sm btn-listen-chapter" id="btn-chapter-listen" title="Nghe đọc bằng giọng nói (V)">' +
      '<span class="listen-dot" aria-hidden="true"></span>' +
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>' +
      '<span id="btn-chapter-listen-label">Nghe Truyện</span>' +
      "</button>" +
      "</div>" +
      "</header>" +
      '<div class="reader-prose" id="reader-prose-container"><div class="reader-loading">Đang mở cuộn sách Chương ' +
      ch.num +
      "...</div></div>" +
      epilogueMarkup +
      '<nav class="reader-bottom-nav" aria-label="Chuyển chương">' +
      (prevHref
        ? '<a href="' + prevHref + '" class="btn btn-outline">← Chương Trước</a>'
        : '<a href="#/truyen/' + novel.slug + '" class="btn btn-outline">← Trang Truyện</a>') +
      '<div class="reader-bottom-mid">' +
      '<button type="button" class="btn btn-outline" id="btn-chapter-toc">Mục Lục</button>' +
      '<button type="button" class="btn btn-outline ' +
      (isBookmarked ? "active" : "") +
      '" id="btn-chapter-bookmark">' +
      (isBookmarked ? "Đã Đánh Dấu" : "Đánh Dấu") +
      "</button>" +
      "</div>" +
      (nextHref
        ? '<a href="' + nextHref + '" class="btn btn-primary">Chương Sau →</a>'
        : '<a href="#/" class="btn btn-primary">Về Thánh Linh Thư Viện →</a>') +
      "</nav>" +
      "</article>" +
      '<aside class="reader-rail" aria-label="Công cụ đọc">' +
      '<button type="button" class="rail-btn" id="rail-tts" title="Nghe đọc bằng giọng nói (V)">' +
      '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>' +
      "<span>Nghe</span></button>" +
      '<button type="button" class="rail-btn" id="rail-toc" title="Mở mục lục (M)">' +
      '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/></svg>' +
      "<span>Mục Lục</span></button>" +
      '<button type="button" class="rail-btn" id="rail-settings" title="Cài đặt chữ &amp; nền (T)">' +
      '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/></svg>' +
      "<span>Cỡ Chữ</span></button>" +
      '<button type="button" class="rail-btn ' +
      (isBookmarked ? "active" : "") +
      '" id="rail-bookmark" title="Đánh dấu chương này">' +
      '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M6 4h12v17l-6-4-6 4V4z"/></svg>' +
      "<span>Lưu</span></button>" +
      '<button type="button" class="rail-btn ' +
      (state.settings.showLore ? "active" : "") +
      '" id="rail-lore" title="Bật/tắt hộp Chú Giải">' +
      '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>' +
      "<span>Chú Giải</span></button>" +
      '<button type="button" class="rail-btn" id="rail-top" title="Lên đầu chương">' +
      '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><polyline points="18 15 12 9 6 15"/></svg>' +
      "<span>Đầu</span></button>" +
      "</aside>" +
      "</div>";

    const selectEl = document.getElementById("reader-ch-select");
    selectEl.addEventListener("change", (e) => {
      window.location.hash = "#/doc/" + novel.slug + "/" + e.target.value;
    });

    document.getElementById("btn-chapter-toc").addEventListener("click", () => {
      renderTocDrawer("");
      openOverlay(tocDrawerEl);
    });
    document.getElementById("rail-toc").addEventListener("click", () => {
      renderTocDrawer("");
      openOverlay(tocDrawerEl);
    });
    document.getElementById("rail-settings").addEventListener("click", () => {
      openOverlay(settingsPanelEl);
    });
    document.getElementById("btn-chapter-bookmark").addEventListener("click", () => toggleBookmark(novel, ch));
    document.getElementById("rail-bookmark").addEventListener("click", () => toggleBookmark(novel, ch));
    document.getElementById("rail-lore").addEventListener("click", (e) => {
      state.settings.showLore = !state.settings.showLore;
      saveState();
      applySettings();
      e.currentTarget.classList.toggle("active", state.settings.showLore);
    });
    document.getElementById("rail-top").addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    document.getElementById("btn-chapter-listen").addEventListener("click", () => {
      ttsToggleOrOpenFromReader(novel, ch);
    });
    document.getElementById("rail-tts").addEventListener("click", () => {
      ttsToggleOrOpenFromReader(novel, ch);
    });
    const proseClickContainer = document.getElementById("reader-prose-container");
    if (proseClickContainer) {
      proseClickContainer.addEventListener("click", (e) => {
        if (!ttsState.isOpen || ttsState.novelSlug !== novel.slug || ttsState.chapterNum !== ch.num) return;
        if (e.target.closest("a, button")) return;
        const sel = window.getSelection ? String(window.getSelection()) : "";
        if (sel && sel.trim().length > 0) return;
        const targetBlock = e.target.closest(".tts-readable");
        if (!targetBlock) return;
        const idx = Number(targetBlock.dataset.ttsIdx);
        if (!Number.isNaN(idx)) {
          ttsJumpToBlock(idx, true);
        }
      });
    }

    const targetSlug = novel.slug;
    const renderTargetNum = ch.num;
    ensurePartLoaded(novel.slug, ch.part)
      .then((partMap) => {
        if (currentNovelSlug !== targetSlug || currentChapterNum !== renderTargetNum) return;
        const bodyObj = partMap && partMap[String(ch.num)];
        const proseEl = document.getElementById("reader-prose-container");
        if (!proseEl) return;
        proseEl.innerHTML = bodyObj ? bodyObj.html : "<p>Không tìm thấy nội dung chương.</p>";

        const savedY = prog.scrollMap[ch.num];
        const autoPlayingThis =
          ttsState.pendingAutoPlay &&
          ttsState.pendingAutoPlay.slug === novel.slug &&
          ttsState.pendingAutoPlay.chapter === ch.num;
        if (!autoPlayingThis && savedY && savedY > 120) {
          setTimeout(() => window.scrollTo(0, savedY), 30);
        } else if (!autoPlayingThis) {
          window.scrollTo(0, 0);
        }

        onReaderProseReady(novel, ch);

        if (ch.part < novel.parts.length && (ch.num % 10 === 0 || ch.num % 10 >= 8)) {
          ensurePartLoaded(novel.slug, ch.part + 1).catch(() => {});
        }
      })
      .catch((err) => {
        const proseEl = document.getElementById("reader-prose-container");
        if (proseEl) {
          proseEl.innerHTML =
            '<div class="search-empty">' +
            escHtml(err.message) +
            '. Vui lòng kiểm tra kết nối mạng và tải lại trang.</div>';
        }
      });
  }

  function renderNovelSwitchBar(baseRoute, activeSlug) {
    return (
      '<div class="novel-switch-bar">' +
      NOVELS.map(
        (n) =>
          '<a href="#/' +
          baseRoute +
          "/" +
          n.slug +
          '" class="novel-switch-btn ' +
          (n.slug === activeSlug ? "active" : "") +
          '">' +
          escHtml(n.title) +
          " (" +
          n.meta.totalChapters.toLocaleString("vi-VN") +
          " Ch.)</a>"
      ).join("") +
      "</div>"
    );
  }

  /* VIEW 3: Full Chapter Index */
  function renderFullToc(slug) {
    const novel = getNovel(slug || state.activeNovel || DEFAULT_SLUG);
    state.activeNovel = novel.slug;
    saveState();
    setActiveNav("novel-" + novel.slug);
    currentNovelSlug = novel.slug;
    currentChapterNum = null;
    readProgressEl.style.width = "0%";
    document.title = "Mục Lục " + novel.meta.totalChapters + " Chương — " + novel.title;

    const prog = getProgress(novel.slug);
    let filterVal = "";
    let vFilter = 1;
    let pFilter = 0;

    function draw() {
      appRoot.innerHTML =
        '<div class="breadcrumb"><a href="#/">Trang Chủ</a> <span>›</span> <a href="#/truyen/' +
        novel.slug +
        '">' +
        escHtml(novel.title) +
        "</a> <span>›</span> <span>Mục Lục</span></div>" +
        '<section class="doc-paper">' +
        renderNovelSwitchBar("muc-luc", novel.slug) +
        '<div class="toc-controls">' +
        "<div>" +
        '<h1 style="margin:0;font-family:Lora,serif;font-size:25px">Mục Lục ' +
        escHtml(novel.title) +
        " (Ch. 1 – " +
        novel.meta.totalChapters.toLocaleString("vi-VN") +
        ")</h1>" +
        '<p class="muted-text">Đã đọc <strong>' +
        prog.readChapters.length +
        "/" +
        novel.meta.totalChapters +
        "</strong> chương · Tổng " +
        novel.meta.totalWords.toLocaleString("vi-VN") +
        " từ</p>" +
        "</div>" +
        '<input type="search" class="toc-filter-input" id="full-toc-filter" placeholder="Tìm tên hoặc số chương (toàn bộ ' +
        novel.meta.totalChapters +
        ' Ch.)..." value="' +
        escHtml(filterVal) +
        '">' +
        "</div>" +
        renderVolumeAndPartPills(novel, vFilter, pFilter, "data-toc-vol", "data-toc-part") +
        '<div id="full-toc-body">' +
        renderPartListMarkup(novel, vFilter, pFilter, filterVal) +
        "</div>" +
        "</section>";

      document.querySelectorAll("[data-toc-vol]").forEach((btn) => {
        btn.addEventListener("click", () => {
          vFilter = Number(btn.dataset.tocVol);
          pFilter = 0;
          draw();
        });
      });
      document.querySelectorAll("[data-toc-part]").forEach((btn) => {
        btn.addEventListener("click", () => {
          pFilter = Number(btn.dataset.tocPart);
          draw();
        });
      });
      document.getElementById("full-toc-filter").addEventListener("input", (e) => {
        filterVal = e.target.value;
        document.getElementById("full-toc-body").innerHTML = renderPartListMarkup(
          novel,
          filterVal.trim() ? 0 : vFilter,
          pFilter,
          filterVal
        );
      });
    }
    draw();
  }

  /* VIEW 4: Glossary Dictionary (Lazy Loaded per Novel) */
  function renderGlossaryPage(slug) {
    const novel = getNovel(slug || state.activeNovel || DEFAULT_SLUG);
    state.activeNovel = novel.slug;
    saveState();
    setActiveNav("");
    currentNovelSlug = novel.slug;
    currentChapterNum = null;
    readProgressEl.style.width = "0%";
    document.title = "Từ Điển Chú Giải — " + novel.title;

    let q = "";
    let cap = 80;
    appRoot.innerHTML =
      '<div class="breadcrumb"><a href="#/">Trang Chủ</a> <span>›</span> <span>Từ Điển Chú Giải</span></div>' +
      '<section class="doc-paper">' +
      renderNovelSwitchBar("chu-giai", novel.slug) +
      '<div class="toc-controls">' +
      "<div>" +
      '<h1 style="margin:0;font-family:Lora,serif;font-size:25px">Từ Điển Chú Giải — ' +
      escHtml(novel.title) +
      " (" +
      novel.meta.totalGlossary.toLocaleString("vi-VN") +
      " Mục)</h1>" +
      '<p class="muted-text">Tổng hợp toàn bộ chú giải từ Chương 1 đến Chương ' +
      novel.meta.totalChapters.toLocaleString("vi-VN") +
      "</p>" +
      "</div>" +
      '<input type="search" class="toc-filter-input" id="gl-page-filter" placeholder="Lọc chú giải (có dấu hoặc không dấu)...">' +
      "</div>" +
      '<div id="gl-page-body"><div class="reader-loading">Đang nạp từ điển Chú Giải...</div></div>' +
      "</section>";

    ensureGlossaryLoaded(novel.slug)
      .then((list) => {
        if (currentChapterNum !== null) return;
        const draw = () => {
          const bodyEl = document.getElementById("gl-page-body");
          if (!bodyEl) return;
          bodyEl.innerHTML = renderGlossaryCards(novel, list, q, cap);
          const moreBtn = bodyEl.querySelector("[data-gl-more]");
          if (moreBtn) {
            moreBtn.addEventListener("click", () => {
              cap = Number(moreBtn.dataset.glMore);
              draw();
            });
          }
        };
        draw();
        const inp = document.getElementById("gl-page-filter");
        if (inp) {
          inp.addEventListener("input", (e) => {
            q = e.target.value;
            cap = 80;
            draw();
          });
        }
      })
      .catch((err) => {
        const bodyEl = document.getElementById("gl-page-body");
        if (bodyEl) bodyEl.innerHTML = '<div class="search-empty">' + escHtml(err.message) + "</div>";
      });
  }

  function attachTocScrollSpy(tocLinks) {
    if (!tocLinks.length) return;
    const targets = Array.from(tocLinks)
      .map((a) => ({ link: a, el: document.getElementById(a.dataset.targetId) }))
      .filter((x) => x.el);

    tocLinks.forEach((a) => {
      a.addEventListener("click", (e) => {
        e.preventDefault();
        const target = document.getElementById(a.dataset.targetId);
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    });

    window.addEventListener(
      "scroll",
      () => {
        if (currentChapterNum !== null) return;
        let activeIdx = 0;
        const offset = 120;
        for (let i = 0; i < targets.length; i++) {
          if (targets[i].el.getBoundingClientRect().top <= offset) {
            activeIdx = i;
          }
        }
        targets.forEach((t, idx) => t.link.classList.toggle("active", idx === activeIdx));
      },
      { passive: true }
    );
  }

  /* VIEW 5: Outline Page (#/dai-cuong/<slug>) */
  function renderOutlinePage(slug) {
    const novel = getNovel(slug || state.activeNovel || DEFAULT_SLUG);
    state.activeNovel = novel.slug;
    saveState();
    setActiveNav("lore");
    currentNovelSlug = novel.slug;
    currentChapterNum = null;
    readProgressEl.style.width = "0%";
    document.title = "Đại Cương — " + novel.title;
    appRoot.innerHTML = '<div class="reader-paper"><div class="reader-loading">Đang mở Đại Cương ' + escHtml(novel.title) + "...</div></div>";

    ensureLoreLoaded()
      .then((lore) => {
        if (currentChapterNum !== null) return;
        const outlinesMap = lore.outlines || {};
        const outline = outlinesMap[novel.slug] || lore.outline;
        const tocHtml = outline.toc
          .slice(0, 260)
          .map(
            (t) =>
              '<li><a href="javascript:void(0)" class="lvl-' +
              t.level +
              '" data-target-id="' +
              escHtml(t.id) +
              '">' +
              escHtml(t.text) +
              "</a></li>"
          )
          .join("");

        const hasSpoilerShield = novel.slug === DEFAULT_SLUG;
        appRoot.innerHTML =
          '<div class="breadcrumb"><a href="#/">Trang Chủ</a> <span>›</span> <span>' +
          escHtml(outline.title) +
          "</span></div>" +
          renderNovelSwitchBar("dai-cuong", novel.slug) +
          (hasSpoilerShield
            ? '<div class="spoiler-banner">' +
              "<span><strong>Lưu ý tiết lộ cốt truyện:</strong> Phần <em>Sổ Định Mệnh Bằng Hữu</em> và <em>Dàn Ý Chi Tiết</em> chứa tình tiết toàn bộ 2.000 chương.</span>" +
              '<button type="button" class="btn btn-outline btn-sm" id="btn-toggle-spoilers">' +
              (state.settings.hideOutlineSpoilers ? "Đang Ẩn Tiết Lộ — Bấm Để Hiện" : "Đang Hiện Đầy Đủ — Bấm Để Ẩn Tiết Lộ") +
              "</button>" +
              "</div>"
            : "") +
          '<div class="doc-layout">' +
          '<aside class="doc-toc-sidebar">' +
          "<h4>Mục Lục Đại Cương</h4>" +
          '<ul class="doc-toc-list">' +
          tocHtml +
          "</ul>" +
          "</aside>" +
          '<article class="doc-paper doc-prose" id="outline-prose">' +
          outline.html +
          "</article>" +
          "</div>";

        if (hasSpoilerShield && state.settings.hideOutlineSpoilers) {
          maskOutlineSpoilers();
        }

        const spBtn = document.getElementById("btn-toggle-spoilers");
        if (spBtn) {
          spBtn.addEventListener("click", () => {
            state.settings.hideOutlineSpoilers = !state.settings.hideOutlineSpoilers;
            saveState();
            renderOutlinePage(novel.slug);
          });
        }

        attachTocScrollSpy(document.querySelectorAll(".doc-toc-list a"));
      })
      .catch((err) => {
        appRoot.innerHTML = '<div class="reader-paper"><div class="search-empty">' + escHtml(err.message) + "</div></div>";
      });
  }

  function maskOutlineSpoilers() {
    const container = document.getElementById("outline-prose");
    if (!container) return;
    const spoilerH2Prefixes = ["PHẦN B2", "PHẦN B4", "PHẦN C", "PHẦN D", "PHẦN E", "PHẦN F", "PHẦN G"];
    const h2s = Array.from(container.querySelectorAll("h2"));
    h2s.forEach((h2) => {
      const txt = h2.textContent.trim();
      if (!spoilerH2Prefixes.some((pref) => txt.startsWith(pref))) return;
      const nodesToWrap = [];
      let cur = h2.nextElementSibling;
      while (cur && cur.tagName !== "H2") {
        nodesToWrap.push(cur);
        cur = cur.nextElementSibling;
      }
      if (!nodesToWrap.length) return;
      const wrapper = document.createElement("div");
      wrapper.className = "spoiler-blurred";
      const inner = document.createElement("div");
      inner.className = "spoiler-blurred-inner";
      nodesToWrap.forEach((node) => inner.appendChild(node));
      const mask = document.createElement("div");
      mask.className = "spoiler-mask-cta";
      mask.innerHTML =
        "<p style='margin:0;font-weight:600'>Nội dung này tiết lộ cốt truyện và số phận nhân vật.</p>" +
        '<button type="button" class="btn btn-primary btn-sm">Mở Xem Mục Này</button>';
      mask.querySelector("button").addEventListener("click", () => {
        wrapper.replaceWith(...Array.from(inner.childNodes));
      });
      wrapper.appendChild(inner);
      wrapper.appendChild(mask);
      h2.after(wrapper);
    });
  }

  /* VIEW 6: Lore Encyclopedia (Volumes 00-07) */
  function renderLoreVolume(code) {
    setActiveNav("lore");
    currentNovelSlug = null;
    currentChapterNum = null;
    readProgressEl.style.width = "0%";
    appRoot.innerHTML = '<div class="reader-paper"><div class="reader-loading">Đang mở Thư Viện Tiên Vực...</div></div>';

    ensureLoreLoaded()
      .then((lore) => {
        if (currentChapterNum !== null) return;
        const vol = lore.volumes.find((v) => v.code === code) || lore.volumes[0];
        document.title = vol.label + " — Thư Viện Tiên Vực";

        const tabsHtml = lore.volumes
          .map(
            (v) =>
              '<a href="#/thu-vien/' +
              v.code +
              '" class="vol-tab ' +
              (v.code === vol.code ? "active" : "") +
              '">' +
              escHtml(v.code) +
              " · " +
              escHtml(v.label.replace(/^Tập \d+:\s*/, "")) +
              "</a>"
          )
          .join("");

        const tocHtml = vol.toc
          .map(
            (t) =>
              '<li><a href="javascript:void(0)" class="lvl-' +
              t.level +
              '" data-target-id="' +
              escHtml(t.id) +
              '">' +
              escHtml(t.text) +
              "</a></li>"
          )
          .join("");

        appRoot.innerHTML =
          '<div class="breadcrumb"><a href="#/">Trang Chủ</a> <span>›</span> <a href="#/thu-vien/00">Thư Viện Tiên Vực</a> <span>›</span> <span>' +
          escHtml(vol.label) +
          "</span></div>" +
          '<div class="doc-toolbar"><div class="vol-tabs">' +
          tabsHtml +
          "</div></div>" +
          '<div class="doc-layout">' +
          '<aside class="doc-toc-sidebar">' +
          "<h4>Nội Dung " +
          escHtml(vol.code) +
          "</h4>" +
          '<ul class="doc-toc-list">' +
          (tocHtml || '<li><span class="muted-text">Tài liệu tổng hợp</span></li>') +
          "</ul>" +
          "</aside>" +
          '<article class="doc-paper doc-prose">' +
          vol.html +
          "</article>" +
          "</div>";

        attachTocScrollSpy(document.querySelectorAll(".doc-toc-list a"));
        window.scrollTo(0, 0);
      })
      .catch((err) => {
        appRoot.innerHTML = '<div class="reader-paper"><div class="search-empty">' + escHtml(err.message) + "</div></div>";
      });
  }

  /* Global Search (Multi-Novel) */
  function highlightSnippet(plain, rawQuery) {
    const normPlain = normalizeVi(plain);
    const normQ = normalizeVi(rawQuery.trim());
    const idx = normPlain.indexOf(normQ);
    if (idx === -1) return escHtml(plain.slice(0, 140)) + "...";
    const start = Math.max(0, idx - 55);
    const end = Math.min(plain.length, idx + normQ.length + 95);
    const prefix = start > 0 ? "..." : "";
    const suffix = end < plain.length ? "..." : "";
    const before = escHtml(plain.slice(start, idx));
    const mid = escHtml(plain.slice(idx, idx + normQ.length));
    const after = escHtml(plain.slice(idx + normQ.length, end));
    return prefix + before + "<mark>" + mid + "</mark>" + after + suffix;
  }

  function runGlobalSearch(rawQuery) {
    const resEl = document.getElementById("search-results");
    const q = rawQuery.trim();
    const normQ = normalizeVi(q);
    if (normQ.length < 2) {
      resEl.innerHTML =
        '<div class="search-empty">Gõ ít nhất 2 ký tự để tìm tiêu đề ' +
        CATALOG.site.totalChapters.toLocaleString("vi-VN") +
        " chương (Truyền Kỳ Thánh Linh &amp; Hoang Tổ), Chú Giải, Đại Cương, Tổ Long và Thư Viện 00–07.</div>";
      return;
    }

    if ((searchScope === "all" || searchScope === "lore") && !window.TTTL_LORE) {
      ensureLoreLoaded()
        .then(() => {
          if (globalSearchInput.value.trim() === q) runGlobalSearch(q);
        })
        .catch(() => {});
    }

    if (searchScope === "all" || searchScope === "glossary") {
      NOVELS.forEach((n) => {
        if (!window.TTTL_GLOSSARY[n.slug]) {
          ensureGlossaryLoaded(n.slug)
            .then(() => {
              if (globalSearchInput.value.trim() === q) runGlobalSearch(q);
            })
            .catch(() => {});
        }
      });
    }

    let html = "";
    let totalHits = 0;

    if (searchScope === "all") {
      const upHits = (CATALOG.upcomingNovels || []).filter((u) =>
        normalizeVi(u.title + " " + u.protagonist + " " + u.tagline).includes(normQ)
      );
      if (upHits.length) {
        totalHits += upHits.length;
        html += '<div class="search-group-title">Dự Án Sắp Ra Mắt</div>';
        html += upHits
          .map(
            (u) =>
              '<a href="#/sap-ra-mat/' +
              escHtml(u.slug) +
              '" class="search-hit" data-search-link>' +
              "<strong>" +
              escHtml(u.title) +
              " (" +
              escHtml(u.protagonist) +
              ")</strong>" +
              "<p>" +
              escHtml(u.tagline) +
              "</p></a>"
          )
          .join("");
      }
    }

    if (searchScope === "all" || searchScope === "chapters") {
      const chHits = [];
      for (let nIdx = 0; nIdx < NOVELS.length; nIdx++) {
        const nov = NOVELS[nIdx];
        const partsStore = window.TTTL_PARTS[nov.slug] || {};
        for (let i = 0; i < nov.chapters.length; i++) {
          const ch = nov.chapters[i];
          const partObj = partsStore[ch.part];
          const plain = partObj && partObj[String(ch.num)] ? partObj[String(ch.num)].plain : "";
          const titleHit = normalizeVi("Chuong " + ch.num + " " + ch.title).includes(normQ);
          const bodyHit = plain && normalizeVi(plain).includes(normQ);
          if (titleHit || bodyHit) {
            chHits.push({ nov, ch, plain });
            if (chHits.length >= 24) break;
          }
        }
        if (chHits.length >= 24) break;
      }
      if (chHits.length) {
        totalHits += chHits.length;
        html +=
          '<div class="search-group-title">Chương Truyện (Đã nạp toàn văn ' +
          countLoadedPartsAll() +
          "/250 phần)</div>";
        html += chHits
          .map(({ nov, ch, plain }) => {
            const snippet = plain
              ? highlightSnippet(plain, q)
              : escHtml(nov.title) + " · Quyển " + ch.volume + " (" + ch.words.toLocaleString("vi-VN") + " từ)";
            return (
              '<a href="#/doc/' +
              nov.slug +
              "/" +
              ch.num +
              '" class="search-hit" data-search-link>' +
              "<strong>[" +
              escHtml(nov.title) +
              "] Ch." +
              ch.num +
              ": " +
              escHtml(ch.title) +
              "</strong>" +
              "<p>" +
              snippet +
              "</p></a>"
            );
          })
          .join("");
      }
    }

    if (searchScope === "all" || searchScope === "glossary") {
      const glHits = [];
      NOVELS.forEach((nov) => {
        const gList = window.TTTL_GLOSSARY[nov.slug] || [];
        for (let i = 0; i < gList.length; i++) {
          const g = gList[i];
          if (normalizeVi(g.title + " " + g.bodyText).includes(normQ)) {
            glHits.push({ nov, g });
            if (glHits.length >= 16) break;
          }
        }
      });
      if (glHits.length) {
        totalHits += glHits.length;
        html += '<div class="search-group-title">Từ Điển Chú Giải</div>';
        html += glHits
          .map(
            ({ nov, g }) =>
              '<a href="#/doc/' +
              nov.slug +
              "/" +
              g.chapterNum +
              '" class="search-hit" data-search-link>' +
              "<strong>[" +
              escHtml(nov.title) +
              "] " +
              escHtml(g.title) +
              " (Ch." +
              g.chapterNum +
              ")</strong>" +
              "<p>" +
              highlightSnippet(g.bodyText, q) +
              "</p></a>"
          )
          .join("");
      }
    }

    if ((searchScope === "all" || searchScope === "lore") && window.TTTL_LORE) {
      const loreHits = [];
      const outlinesMap = window.TTTL_LORE.outlines || {};
      NOVELS.forEach((nov) => {
        const o = outlinesMap[nov.slug];
        if (o && normalizeVi(o.plain).includes(normQ)) {
          loreHits.push({
            href: "#/dai-cuong/" + nov.slug,
            title: o.title,
            snippet: highlightSnippet(o.plain, q)
          });
        }
      });
      window.TTTL_LORE.volumes.forEach((v) => {
        if (normalizeVi(v.title + " " + v.plain).includes(normQ)) {
          loreHits.push({
            href: "#/thu-vien/" + v.code,
            title: v.label,
            snippet: highlightSnippet(v.plain, q)
          });
        }
      });
      if (loreHits.length) {
        totalHits += loreHits.length;
        html += '<div class="search-group-title">Đại Cương &amp; Thư Viện Tiên Vực</div>';
        html += loreHits
          .map(
            (item) =>
              '<a href="' +
              item.href +
              '" class="search-hit" data-search-link>' +
              "<strong>" +
              escHtml(item.title) +
              "</strong>" +
              "<p>" +
              item.snippet +
              "</p></a>"
          )
          .join("");
      }
    }

    resEl.innerHTML =
      totalHits > 0
        ? html
        : '<div class="search-empty">Chưa thấy kết quả trong phần đã nạp. Hãy bấm <strong>Nạp toàn văn (250 phần)</strong> ở trên nếu muốn dò từng câu thoại trong đủ 2.500 chương.</div>';
  }

  /* Router */
  function handleRoute() {
    closeAllOverlays();
    if (mobileNavEl) mobileNavEl.hidden = true;
    const rawHash = window.location.hash || "#/";
    const hash = rawHash.replace(/^#/, "");

    const docSlugMatch = hash.match(/^\/doc\/([a-z0-9-]+)\/(\d+)/);
    const docLegacyMatch = !docSlugMatch ? hash.match(/^\/doc\/(\d+)/) : null;

    if (docSlugMatch || docLegacyMatch) {
      const targetSlug = docSlugMatch ? docSlugMatch[1] : DEFAULT_SLUG;
      const nextChNum = Number(docSlugMatch ? docSlugMatch[2] : docLegacyMatch[1]);
      if (
        ttsState.isOpen &&
        (ttsState.novelSlug !== targetSlug || ttsState.chapterNum !== nextChNum)
      ) {
        cancelSpeechOnly();
        ttsState.isPlaying = false;
        ttsState.isPaused = false;
        ttsState.blocks = [];
        ttsState.chunks = [];
        ttsState.chunkIdx = 0;
        if (
          !ttsState.pendingAutoPlay ||
          ttsState.pendingAutoPlay.slug !== targetSlug ||
          ttsState.pendingAutoPlay.chapter !== nextChNum
        ) {
          ttsState.pendingAutoPlay = null;
        }
      }
      renderReader(targetSlug, nextChNum);
      return;
    }

    if (ttsState.isOpen) {
      ttsCloseBar();
    }

    if (hash === "" || hash === "/") {
      renderPortalHome();
      window.scrollTo(0, 0);
      return;
    }
    if (hash.startsWith("/kho-truyen")) {
      renderLibraryPage();
      window.scrollTo(0, 0);
      return;
    }
    const novelMatch = hash.match(/^\/truyen\/([a-z0-9-]+)/);
    if (novelMatch) {
      renderNovelHome(novelMatch[1]);
      window.scrollTo(0, 0);
      return;
    }
    const upMatch = hash.match(/^\/sap-ra-mat\/([a-z0-9-]+)/);
    if (upMatch) {
      renderUpcomingDetail(upMatch[1]);
      window.scrollTo(0, 0);
      return;
    }
    if (hash.startsWith("/sap-ra-mat")) {
      renderUpcomingList();
      window.scrollTo(0, 0);
      return;
    }
    const tocMatch = hash.match(/^\/muc-luc(?:\/([a-z0-9-]+))?/);
    if (tocMatch) {
      renderFullToc(tocMatch[1]);
      window.scrollTo(0, 0);
      return;
    }
    const glMatch = hash.match(/^\/chu-giai(?:\/([a-z0-9-]+))?/);
    if (glMatch) {
      renderGlossaryPage(glMatch[1]);
      window.scrollTo(0, 0);
      return;
    }
    const outMatch = hash.match(/^\/dai-cuong(?:\/([a-z0-9-]+))?/);
    if (outMatch) {
      renderOutlinePage(outMatch[1]);
      window.scrollTo(0, 0);
      return;
    }
    const loreMatch = hash.match(/^\/thu-vien\/(\d{2})/);
    if (loreMatch) {
      renderLoreVolume(loreMatch[1]);
      return;
    }
    if (hash.startsWith("/thu-vien")) {
      renderLoreVolume("00");
      return;
    }
    renderPortalHome();
  }

  /* Listeners */
  window.addEventListener("hashchange", handleRoute);

  window.addEventListener(
    "scroll",
    () => {
      if (currentChapterNum === null || !currentNovelSlug) {
        readProgressEl.style.width = "0%";
        return;
      }
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const pct = docHeight > 0 ? Math.min(100, Math.max(0, (window.scrollY / docHeight) * 100)) : 0;
      readProgressEl.style.width = pct.toFixed(1) + "%";
      getProgress(currentNovelSlug).scrollMap[currentChapterNum] = Math.round(window.scrollY);
      saveState();
    },
    { passive: true }
  );

  document.getElementById("btn-open-search").addEventListener("click", () => {
    openOverlay(searchModalEl);
    const inp = document.getElementById("global-search-input");
    setTimeout(() => inp.focus(), 20);
  });

  document.getElementById("btn-open-bookmarks").addEventListener("click", () => {
    renderBookmarksDrawer();
    openOverlay(bookmarksDrawerEl);
  });

  document.getElementById("btn-open-settings").addEventListener("click", () => {
    openOverlay(settingsPanelEl);
  });

  document.getElementById("btn-mobile-menu").addEventListener("click", () => {
    mobileNavEl.hidden = !mobileNavEl.hidden;
  });

  backdropEl.addEventListener("click", closeAllOverlays);
  document.querySelectorAll("[data-close-overlay]").forEach((btn) => {
    btn.addEventListener("click", closeAllOverlays);
  });

  document.getElementById("drawer-toc-filter").addEventListener("input", (e) => {
    renderTocDrawer(e.target.value);
  });
  tocDrawerEl.addEventListener("click", (e) => {
    if (e.target.closest("a")) closeAllOverlays();
  });

  bookmarksDrawerEl.addEventListener("click", (e) => {
    const delBtn = e.target.closest("[data-del-bm]");
    if (delBtn) {
      const idx = Number(delBtn.dataset.delBm);
      const sorted = state.bookmarks.slice().sort((a, b) => a.chapter - b.chapter);
      const removed = sorted[idx];
      if (removed) {
        state.bookmarks = state.bookmarks.filter((b) => b !== removed);
        saveState();
        updateHeaderLinks();
        renderBookmarksDrawer();
        if (
          currentChapterNum === removed.chapter &&
          currentNovelSlug === (removed.novelSlug || DEFAULT_SLUG)
        ) {
          const bmBtn = document.getElementById("btn-chapter-bookmark");
          const railBm = document.getElementById("rail-bookmark");
          if (bmBtn) {
            bmBtn.textContent = "Đánh Dấu";
            bmBtn.classList.remove("active");
          }
          if (railBm) railBm.classList.remove("active");
        }
      }
      return;
    }
    if (e.target.closest("[data-close-bm]")) {
      closeAllOverlays();
    }
  });

  document.querySelectorAll("#theme-swatches .swatch").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.settings.theme = btn.dataset.themeVal;
      saveState();
      applySettings();
    });
  });

  document.querySelectorAll("#font-choices button").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.settings.font = btn.dataset.fontVal;
      saveState();
      applySettings();
    });
  });

  document.getElementById("btn-font-dec").addEventListener("click", () => {
    state.settings.fontSize = Math.max(15, state.settings.fontSize - 1);
    saveState();
    applySettings();
  });

  document.getElementById("btn-font-inc").addEventListener("click", () => {
    state.settings.fontSize = Math.min(26, state.settings.fontSize + 1);
    saveState();
    applySettings();
  });

  document.getElementById("btn-lh-dec").addEventListener("click", () => {
    state.settings.lineHeight = Math.max(1.55, Math.round((state.settings.lineHeight - 0.1) * 100) / 100);
    saveState();
    applySettings();
  });

  document.getElementById("btn-lh-inc").addEventListener("click", () => {
    state.settings.lineHeight = Math.min(2.2, Math.round((state.settings.lineHeight + 0.1) * 100) / 100);
    saveState();
    applySettings();
  });

  document.querySelectorAll("#width-choices button").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.settings.width = Number(btn.dataset.widthVal);
      saveState();
      applySettings();
    });
  });

  document.querySelectorAll("#align-choices button").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.settings.align = btn.dataset.alignVal;
      saveState();
      applySettings();
    });
  });

  document.querySelectorAll("#lore-toggle-choices button").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.settings.showLore = btn.dataset.loreVal === "show";
      saveState();
      applySettings();
    });
  });

  const globalSearchInput = document.getElementById("global-search-input");
  let searchTimer = null;
  globalSearchInput.addEventListener("input", (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => runGlobalSearch(e.target.value), 120);
  });

  document.querySelectorAll("#search-scopes .scope-chip[data-scope]").forEach((btn) => {
    btn.addEventListener("click", () => {
      searchScope = btn.dataset.scope;
      document
        .querySelectorAll("#search-scopes .scope-chip[data-scope]")
        .forEach((c) => c.classList.toggle("active", c === btn));
      runGlobalSearch(globalSearchInput.value);
    });
  });

  const deepLoadBtn = document.getElementById("btn-deep-load-search");
  if (deepLoadBtn) {
    deepLoadBtn.addEventListener("click", () => {
      deepLoadBtn.disabled = true;
      ensureAllPartsLoaded((done, total) => {
        deepLoadBtn.textContent = "Đang nạp (" + done + "/" + total + ")...";
      })
        .then(() => {
          deepLoadBtn.textContent = "Đã nạp đủ 250 phần ✓";
          deepLoadBtn.classList.add("done");
          if (globalSearchInput.value.trim().length >= 2) {
            runGlobalSearch(globalSearchInput.value);
          }
        })
        .catch(() => {
          deepLoadBtn.textContent = "Thử nạp lại toàn văn";
          deepLoadBtn.disabled = false;
        });
    });
  }

  searchModalEl.addEventListener("click", (e) => {
    if (e.target.closest("[data-search-link]")) closeAllOverlays();
  });

  document.addEventListener("keydown", (e) => {
    const tag = (e.target && e.target.tagName) || "";
    const inInput = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openOverlay(searchModalEl);
      setTimeout(() => globalSearchInput.focus(), 20);
      return;
    }
    if (e.key === "Escape") {
      closeAllOverlays();
      return;
    }
    if (inInput) return;

    if (e.key.toLowerCase() === "t") {
      if (settingsPanelEl.hidden) openOverlay(settingsPanelEl);
      else closeAllOverlays();
    } else if (e.key.toLowerCase() === "m") {
      if (tocDrawerEl.hidden) {
        renderTocDrawer("");
        openOverlay(tocDrawerEl);
      } else {
        closeAllOverlays();
      }
    } else if (currentChapterNum !== null && currentNovelSlug) {
      const nov = getNovel(currentNovelSlug);
      const k = e.key.toLowerCase();
      if (k === "v") {
        e.preventDefault();
        const ch = nov.chapters.find((c) => c.num === currentChapterNum);
        if (ch) ttsToggleOrOpenFromReader(nov, ch);
      } else if (e.key === " " && ttsState.isOpen) {
        const isInteractive = tag === "BUTTON" || tag === "A";
        if (!isInteractive) {
          e.preventDefault();
          ttsTogglePlayPause();
        }
      } else if (e.key === "ArrowLeft" && currentChapterNum > 1) {
        window.location.hash = "#/doc/" + nov.slug + "/" + (currentChapterNum - 1);
      } else if (e.key === "ArrowRight" && currentChapterNum < nov.chapters.length) {
        window.location.hash = "#/doc/" + nov.slug + "/" + (currentChapterNum + 1);
      }
    }
  });

  /* === CHẾ ĐỘ ĐỌC BẰNG GIỌNG NÓI ĐA TÁC PHẨM v2 (WEB SPEECH API) === */
  const TTS_SUPPORTED =
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof SpeechSynthesisUtterance !== "undefined";
  const TTS_RATES = [0.85, 0.95, 1.05, 1.2, 1.35, 1.5, 1.75, 2.0];
  const TTS_PREQUEUE_DEPTH = 2;

  const TTS_PRESETS = {
    natural: {
      label: "Tự Nhiên",
      genderPref: "any",
      rate: 1.05,
      pitch: 1.0,
      fallbackPitch: 1.0,
      pauseMode: "smooth"
    },
    male_deep: {
      label: "Nam Trầm",
      genderPref: "male",
      rate: 0.98,
      pitch: 0.96,
      fallbackPitch: 0.8,
      pauseMode: "smooth"
    },
    female_soft: {
      label: "Nữ Dịu",
      genderPref: "female",
      rate: 0.94,
      pitch: 1.04,
      fallbackPitch: 1.12,
      pauseMode: "natural"
    },
    youth_action: {
      label: "Hào Hùng",
      genderPref: "male",
      rate: 1.18,
      pitch: 1.06,
      fallbackPitch: 0.94,
      pauseMode: "smooth"
    },
    ancient_narrator: {
      label: "Cổ Phong",
      genderPref: "male",
      rate: 0.9,
      pitch: 0.88,
      fallbackPitch: 0.78,
      pauseMode: "expressive"
    },
    fast_binge: {
      label: "Đọc Nhanh",
      genderPref: "any",
      rate: 1.45,
      pitch: 1.0,
      fallbackPitch: 1.0,
      pauseMode: "smooth"
    }
  };

  const ttsState = {
    isOpen: false,
    isPlaying: false,
    isPaused: false,
    novelSlug: DEFAULT_SLUG,
    chapterNum: null,
    chapterTitle: "",
    blocks: [],
    blockIdx: 0,
    chunkIdx: 0,
    chunks: [],
    queueBlockIdx: 0,
    queueChunkIdx: 0,
    queueChunks: [],
    activeUtterances: [],
    sessionId: 0,
    startDelayId: null,
    watchdogId: null,
    lastEnqueuedAt: 0,
    lastProgressAt: 0,
    currentItemStartedAt: 0,
    stallRetries: 0,
    errorRetries: 0,
    fallbackVoice: null,
    pendingAutoPlay: null,
    sleepMode: "0",
    sleepEndsAt: 0,
    sleepTimerId: null,
    wakeLock: null,
    statusNote: "",
    voices: []
  };

  const ttsBarEl = document.getElementById("tts-player-bar");
  const ttsProgressEl = document.getElementById("tts-progress-fill");
  const ttsBtnPrevEl = document.getElementById("tts-btn-prev");
  const ttsBtnPlayEl = document.getElementById("tts-btn-play");
  const ttsPlayIconEl = document.getElementById("tts-play-icon");
  const ttsPlayLabelEl = document.getElementById("tts-play-label");
  const ttsBtnNextEl = document.getElementById("tts-btn-next");
  const ttsStatusTitleEl = document.getElementById("tts-status-title");
  const ttsStatusSubEl = document.getElementById("tts-status-sub");
  const ttsBtnRateEl = document.getElementById("tts-btn-rate");
  const ttsBtnExpandEl = document.getElementById("tts-btn-expand");
  const ttsBtnCloseEl = document.getElementById("tts-btn-close");
  const ttsOptionsPanelEl = document.getElementById("tts-options-panel");
  const ttsVoiceSelectEl = document.getElementById("tts-voice-select");
  const ttsBtnTestVoiceEl = document.getElementById("tts-btn-test-voice");
  const ttsBtnReloadVoicesEl = document.getElementById("tts-btn-reload-voices");
  const ttsVoiceHintEl = document.getElementById("tts-voice-hint");
  const ttsRateRangeEl = document.getElementById("tts-rate-range");
  const ttsRateValEl = document.getElementById("tts-rate-val");
  const ttsPitchRangeEl = document.getElementById("tts-pitch-range");
  const ttsPitchValEl = document.getElementById("tts-pitch-val");
  const ttsUnsupportedEl = document.getElementById("tts-unsupported-note");

  function cleanForSpeech(raw, mode) {
    const pauseMode =
      mode || (typeof state !== "undefined" && state && state.settings && state.settings.ttsPauseMode) || "smooth";
    let s = String(raw || "")
      .replace(/[【】\[\]★☆◆◇•·→←]+/g, " ")
      .replace(/\*{2,}/g, " ")
      .replace(/["'“”‘’«»]/g, " ")
      .replace(/[()]/g, ", ")
      .replace(/\bCh\.\s*(\d+)/gi, "Chương $1")
      .replace(/\bQ\.\s*(\d+)/gi, "Quyển $1")
      .replace(/\s*\/\s*/g, ", ");

    if (pauseMode === "smooth") {
      s = s
        .replace(/\.{2,}|[…—–;:]+/g, ", ")
        .replace(/,\s*,+/g, ", ")
        .replace(/([.?!])\s*,+/g, "$1 ")
        .replace(/,\s*([.?!])/g, "$1");
    } else if (pauseMode === "natural") {
      s = s
        .replace(/\.{2,}|[…—–:]+/g, ", ")
        .replace(/,\s*,+/g, ", ")
        .replace(/([.?!])\s*,+/g, "$1 ");
    } else {
      s = s.replace(/\s*[—–]\s*/g, ", ");
    }

    return s.replace(/\s+/g, " ").trim();
  }

  function isVietnameseVoice(v) {
    const lang = String((v && v.lang) || "");
    const comb = String((v && v.name) || "") + " " + String((v && v.voiceURI) || "");
    return /^vi([-_]|$)/i.test(lang) || /vietnam|việt|hoaimy|namminh/i.test(comb);
  }

  function isMultilingualVoice(v) {
    if (!v || isVietnameseVoice(v)) return false;
    const comb = String(v.name || "") + " " + String(v.voiceURI || "");
    return /multilingual/i.test(comb);
  }

  function describeVoice(v) {
    const rawName = String((v && v.name) || "Giọng mặc định");
    const rawUri = String((v && v.voiceURI) || "");
    const lang = String((v && v.lang) || "");
    const comb = (rawName + " " + rawUri).toLowerCase();
    const isVi = isVietnameseVoice(v);
    const isMulti = isMultilingualVoice(v);
    const isLocal = Boolean(v && v.localService);
    const isNatural = /natural|online|neural|enhanced|premium|hoaimy|namminh|multilingual/i.test(comb);

    let gender = "unknown";
    let label = rawName;

    if (/hoaimy/.test(comb)) {
      gender = "female";
      label = "Hoài Mỹ · Nữ Tự Nhiên (Edge)";
    } else if (/namminh/.test(comb)) {
      gender = "male";
      label = "Nam Minh · Nam Trầm Ấm (Edge)";
    } else if (/\bmicrosoft\s+an\b/.test(comb) || (isVi && /\ban\b/.test(comb) && /microsoft/.test(comb))) {
      gender = "female";
      label = "An · Nữ Nội Bộ (Windows)";
    } else if (/vi-vn-x-vid|\bvid\b/.test(comb)) {
      gender = "male";
      label = "Google Nam Trầm (VID)" + (isLocal ? " · Nội bộ" : " · Trực tuyến");
    } else if (/vi-vn-x-vie|\bvie\b/.test(comb)) {
      gender = "male";
      label = "Google Nam Thanh Niên (VIE)" + (isLocal ? " · Nội bộ" : " · Trực tuyến");
    } else if (/vi-vn-x-gft|\bgft\b/.test(comb)) {
      gender = "female";
      label = "Google Nữ Dịu Dàng (GFT)" + (isLocal ? " · Nội bộ" : " · Trực tuyến");
    } else if (/vi-vn-x-vic|\bvic\b/.test(comb)) {
      gender = "female";
      label = "Google Nữ Trong Trẻo (VIC)" + (isLocal ? " · Nội bộ" : " · Trực tuyến");
    } else if (/vi-vn-x-vif|\bvif\b/.test(comb)) {
      gender = "female";
      label = "Google Nữ Tự Nhiên (VIF)" + (isLocal ? " · Nội bộ" : " · Trực tuyến");
    } else if (/samsung|smt/i.test(comb) && isVi) {
      gender = /\bmale|\bnam\b/.test(comb) ? "male" : /\bfemale|\bnu\b|\bnữ\b/.test(comb) ? "female" : "unknown";
      label = "Samsung Tiếng Việt (Nội bộ)";
    } else if (/\blinh\b/.test(comb)) {
      gender = "female";
      const tier = /premium/i.test(comb) ? "Cao Cấp" : /enhanced/i.test(comb) ? "Nâng Cao" : "Chuẩn";
      label = "Linh · Nữ Apple (" + tier + ")";
    } else if (isMulti) {
      if (/andrew|brian|remy|florian|giuseppe|hyunsu|yunxi|male/.test(comb)) gender = "male";
      else if (/ava|emma|vivienne|seraphina|xiaoxiao|female/.test(comb)) gender = "female";
      const shortName = rawName
        .replace(/^Microsoft\s+/i, "")
        .replace(/\s*Multilingual.*$/i, "")
        .trim();
      const gTag = gender === "male" ? "Nam" : gender === "female" ? "Nữ" : "Đa ngữ";
      label = shortName + " · " + gTag + " Đa Ngôn Ngữ (Edge)";
    } else if (/google/.test(comb) && isVi) {
      label = "Google Tiếng Việt" + (isLocal ? " (Nội bộ)" : " (Trực tuyến)");
    } else {
      if (/\bmale\b|\bnam\b|david|mark|guy|christopher|eric|ryan|steffan/.test(comb)) gender = "male";
      else if (/\bfemale\b|\bnu\b|\bnữ\b|zira|hazel|aria|jenny|michelle|mai|lan|huong/.test(comb)) gender = "female";
      if (lang && !rawName.includes(lang)) {
        label = rawName + " (" + lang + ")";
      }
    }

    return {
      voice: v,
      label: label,
      gender: gender,
      isVi: isVi,
      isMulti: isMulti,
      isNatural: isNatural,
      isLocal: isLocal
    };
  }

  function scoreVoice(v) {
    const info = describeVoice(v);
    let score = 0;
    if (info.isVi) score += 1000;
    else if (info.isMulti) score += 450;
    if (info.isNatural) score += 140;
    if (/hoaimy|namminh|google|linh|vid|gft/i.test(String((v && v.name) || "") + " " + String((v && v.voiceURI) || ""))) {
      score += 80;
    }
    if (info.isLocal) score += 15;
    return score;
  }

  function getSelectedVoice() {
    if (!ttsState.voices.length) return null;
    const found = ttsState.voices.find((v) => v.voiceURI === state.settings.ttsVoiceURI);
    if (found) return found;
    return (
      ttsState.voices.find(isVietnameseVoice) ||
      ttsState.voices.find(isMultilingualVoice) ||
      ttsState.voices[0] ||
      null
    );
  }

  function getEffectiveVoice() {
    if (ttsState.fallbackVoice) return ttsState.fallbackVoice;
    return getSelectedVoice();
  }

  function findLocalVietnameseVoice() {
    if (!ttsState.voices.length) return null;
    return ttsState.voices.find((v) => isVietnameseVoice(v) && v.localService) || null;
  }

  function getAdaptiveChunkLimit(voice) {
    if (voice && voice.localService) return 360;
    return 230;
  }

  function splitIntoSpeechChunks(text, maxLen) {
    const limit = maxLen || getAdaptiveChunkLimit(getEffectiveVoice());
    const cleaned = cleanForSpeech(text);
    if (!cleaned) return [];
    if (cleaned.length <= limit) return [cleaned];

    const sentences = cleaned
      .replace(/([.!?;…]+)\s+/g, "$1\n")
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);

    const chunks = [];
    let buf = "";

    function pushLongSegment(seg) {
      const parts = seg
        .replace(/([,:]+)\s+/g, "$1\n")
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      let sub = "";
      for (let i = 0; i < parts.length; i++) {
        const piece = parts[i];
        if (piece.length > limit) {
          if (sub) {
            chunks.push(sub);
            sub = "";
          }
          const words = piece.split(/\s+/);
          let wBuf = "";
          for (let j = 0; j < words.length; j++) {
            const w = words[j];
            if (wBuf && (wBuf + " " + w).length > limit) {
              chunks.push(wBuf);
              wBuf = w;
            } else {
              wBuf = wBuf ? wBuf + " " + w : w;
            }
          }
          if (wBuf) chunks.push(wBuf);
        } else if (sub && (sub + " " + piece).length > limit) {
          chunks.push(sub);
          sub = piece;
        } else {
          sub = sub ? sub + " " + piece : piece;
        }
      }
      if (sub) chunks.push(sub);
    }

    for (let i = 0; i < sentences.length; i++) {
      const sent = sentences[i];
      if (sent.length > limit) {
        if (buf) {
          chunks.push(buf);
          buf = "";
        }
        pushLongSegment(sent);
      } else if (buf && (buf + " " + sent).length > limit) {
        chunks.push(buf);
        buf = sent;
      } else {
        buf = buf ? buf + " " + sent : sent;
      }
    }
    if (buf) chunks.push(buf);
    return chunks;
  }

  function isChromeDesktop() {
    if (typeof navigator === "undefined") return false;
    const ua = String(navigator.userAgent || "");
    return /Chrome\//i.test(ua) && !/Edg\//i.test(ua) && !/Android|iPhone|iPad|Mobile/i.test(ua);
  }

  function getDeviceVoiceTip(viCount, multiCount, totalRaw) {
    const ua = typeof navigator !== "undefined" ? String(navigator.userAgent || "") : "";
    if (totalRaw === 0) {
      return {
        isInfo: false,
        text: "Đang tải danh sách giọng từ thiết bị (hệ thống vẫn mặc định đọc chuẩn vi-VN). Nhấn 'Tải lại' nếu chưa thấy giọng."
      };
    }
    if (/Android/i.test(ua)) {
      if (viCount <= 1) {
        return {
          isInfo: true,
          text: "Mẹo Android: Vào Cài đặt → Hệ thống/Hỗ trợ → Chuyển văn bản thành giọng nói (Google TTS) → Dữ liệu giọng nói → Tiếng Việt (Việt Nam) để tải đủ giọng Nam/Nữ (VID, VIE, GFT, VIC, VIF)."
        };
      }
      return {
        isInfo: true,
        text: "Đã tìm thấy " + viCount + " giọng Tiếng Việt trên Android. Nếu giọng mạng chập chờn, hệ thống sẽ tự chuyển sang giọng nội bộ."
      };
    }
    if (/iPhone|iPad|iPod/i.test(ua)) {
      return {
        isInfo: true,
        text: "Mẹo iPhone/iPad: Vào Cài đặt → Trợ năng → Nội dung được đọc → Giọng nói → Tiếng Việt để tải bản Linh (Nâng Cao / Cao Cấp) nghe tự nhiên và giữ màn hình mượt."
      };
    }
    if (viCount === 0 && multiCount > 0) {
      return {
        isInfo: true,
        text: "PC chưa có gói giọng Tiếng Việt riêng — hãy chọn giọng Đa Ngôn Ngữ (Edge) ở trên hoặc mở bằng Microsoft Edge để có sẵn giọng Nam Minh & Hoài Mỹ."
      };
    }
    if (viCount <= 1) {
      return {
        isInfo: true,
        text: "Mẹo PC: Mở trang bằng Microsoft Edge để dùng miễn phí 2 giọng AI tự nhiên Tiếng Việt (Nam Minh & Hoài Mỹ) cùng các giọng Đa Ngôn Ngữ, hoặc cài gói Tiếng Việt trong Cài đặt Windows."
      };
    }
    return {
      isInfo: true,
      text: "Đã nhận " + viCount + " giọng Tiếng Việt" + (multiCount > 0 ? " + " + multiCount + " giọng Đa Ngôn Ngữ" : "") + ". Đang bật chế độ nạp gối đầu chống ngắt quãng."
    };
  }

  function refreshVoices() {
    if (!TTS_SUPPORTED || !window.speechSynthesis.getVoices) return;
    const raw = window.speechSynthesis.getVoices() || [];
    const sorted = raw.slice().sort((a, b) => scoreVoice(b) - scoreVoice(a));
    ttsState.voices = sorted;

    const described = sorted.map((v) => describeVoice(v));
    const viDescribed = described.filter((d) => d.isVi);
    const viFeatured = viDescribed.filter((d) => d.isNatural || !d.isLocal);
    const viLocal = viDescribed.filter((d) => !d.isNatural && d.isLocal);
    const multiDescribed = described.filter((d) => d.isMulti);
    const otherDescribed = described.filter((d) => !d.isVi && !d.isMulti);

    if (!state.settings.ttsVoiceURI || !sorted.some((v) => v.voiceURI === state.settings.ttsVoiceURI)) {
      if (viDescribed.length > 0) {
        state.settings.ttsVoiceURI = viDescribed[0].voice.voiceURI;
      } else if (multiDescribed.length > 0) {
        state.settings.ttsVoiceURI = multiDescribed[0].voice.voiceURI;
      } else if (sorted.length > 0) {
        state.settings.ttsVoiceURI = sorted[0].voiceURI;
      }
    }

    if (ttsVoiceSelectEl) {
      const renderGroup = (label, list) => {
        if (!list.length) return "";
        let h = '<optgroup label="' + escHtml(label) + '">';
        list.forEach((d) => {
          const sel = d.voice.voiceURI === state.settings.ttsVoiceURI ? " selected" : "";
          h += '<option value="' + escHtml(d.voice.voiceURI) + '"' + sel + ">" + escHtml(d.label) + "</option>";
        });
        h += "</optgroup>";
        return h;
      };

      let optHtml = "";
      optHtml += renderGroup("Giọng Tiếng Việt Nổi Bật (Tự Nhiên / Trực Tuyến)", viFeatured);
      optHtml += renderGroup("Giọng Tiếng Việt Nội Bộ (Ổn định · Không cần mạng)", viLocal);
      optHtml += renderGroup("Giọng Đa Ngôn Ngữ (Đọc được Tiếng Việt — PC/Edge)", multiDescribed);
      optHtml += renderGroup("Giọng khác trên thiết bị", otherDescribed.slice(0, 15));
      if (!optHtml) {
        optHtml = '<option value="">Mặc định trình duyệt (Tiếng Việt)</option>';
      }
      ttsVoiceSelectEl.innerHTML = optHtml;
    }

    if (ttsVoiceHintEl) {
      const tip = getDeviceVoiceTip(viDescribed.length, multiDescribed.length, raw.length);
      ttsVoiceHintEl.hidden = false;
      ttsVoiceHintEl.classList.toggle("is-info", Boolean(tip.isInfo));
      ttsVoiceHintEl.textContent = tip.text;
    }
    syncTtsUi();
  }

  function applyTtsPreset(presetKey, shouldRestart) {
    const preset = TTS_PRESETS[presetKey];
    if (!preset) return;

    state.settings.ttsPreset = presetKey;
    state.settings.ttsRate = preset.rate;
    state.settings.ttsPauseMode = preset.pauseMode;
    ttsState.fallbackVoice = null;

    const described = ttsState.voices.map((v) => describeVoice(v));
    const viDescribed = described.filter((d) => d.isVi);
    const multiDescribed = described.filter((d) => d.isMulti);

    let chosen = null;
    if (preset.genderPref !== "any") {
      chosen = viDescribed.find((d) => d.gender === preset.genderPref) || null;
      if (chosen) {
        state.settings.ttsPitch = preset.pitch;
      } else if (viDescribed.length > 0) {
        chosen = viDescribed.find((d) => d.voice.voiceURI === state.settings.ttsVoiceURI) || viDescribed[0];
        state.settings.ttsPitch = preset.fallbackPitch || preset.pitch;
      } else if (multiDescribed.length > 0) {
        chosen = multiDescribed.find((d) => d.gender === preset.genderPref) || multiDescribed[0];
        state.settings.ttsPitch = chosen.gender === preset.genderPref ? preset.pitch : preset.fallbackPitch || preset.pitch;
      } else {
        state.settings.ttsPitch = preset.fallbackPitch || preset.pitch;
      }
    } else {
      chosen =
        viDescribed.find((d) => d.voice.voiceURI === state.settings.ttsVoiceURI) ||
        viDescribed[0] ||
        multiDescribed[0] ||
        null;
      state.settings.ttsPitch = preset.pitch;
    }

    if (chosen) {
      state.settings.ttsVoiceURI = chosen.voice.voiceURI;
    }

    saveState();
    refreshVoices();
    if (shouldRestart && ttsState.isPlaying) {
      ttsStartPlayback({ blockIdx: ttsState.blockIdx, chunkIdx: 0 });
    }
  }

  function clearSpeechHighlight() {
    document.querySelectorAll(".tts-speaking").forEach((el) => {
      el.classList.remove("tts-speaking");
    });
  }

  function highlightSpeakingBlock(idx) {
    clearSpeechHighlight();
    const blk = ttsState.blocks[idx];
    if (!blk || !blk.el) return;
    blk.el.classList.add("tts-speaking");
    if (state.settings.ttsAutoScroll && typeof blk.el.scrollIntoView === "function") {
      blk.el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function collectChapterBlocks(ch) {
    const proseEl = document.getElementById("reader-prose-container");
    document.querySelectorAll(".tts-readable").forEach((el) => {
      el.classList.remove("tts-readable");
      delete el.dataset.ttsIdx;
    });
    clearSpeechHighlight();
    if (!proseEl || !ch) return [];

    const blocks = [];
    const titleEl = document.querySelector(".chapter-title");
    if (titleEl) {
      const idx = blocks.length;
      blocks.push({
        el: titleEl,
        text: "Chương " + ch.num + ". " + ch.title,
        isTitle: true
      });
      titleEl.dataset.ttsIdx = String(idx);
    }

    const children = Array.from(proseEl.children || []);
    children.forEach((node) => {
      if (node.classList && node.classList.contains("scene-break")) return;
      if (node.classList && node.classList.contains("reader-loading")) return;
      if (node.classList && node.classList.contains("lore-callout")) {
        if (!(state.settings.ttsReadLore && state.settings.showLore)) return;
        const tEl = node.querySelector(".lore-callout-title");
        const bEl = node.querySelector(".lore-callout-body");
        const loreText = cleanForSpeech(
          (tEl ? tEl.textContent : "") + ". " + (bEl ? bEl.textContent : node.textContent)
        );
        if (!loreText) return;
        const idx = blocks.length;
        node.dataset.ttsIdx = String(idx);
        node.classList.add("tts-readable");
        blocks.push({ el: node, text: loreText, isTitle: false });
        return;
      }
      const tag = node.tagName || "";
      if (
        tag === "P" ||
        tag === "BLOCKQUOTE" ||
        tag === "H2" ||
        tag === "H3" ||
        tag === "H4" ||
        tag === "UL" ||
        tag === "OL"
      ) {
        const cleaned = cleanForSpeech(node.textContent);
        if (!cleaned) return;
        const idx = blocks.length;
        node.dataset.ttsIdx = String(idx);
        node.classList.add("tts-readable");
        blocks.push({ el: node, text: cleaned, isTitle: false });
      }
    });

    return blocks;
  }

  function stopTtsWatchdog() {
    if (ttsState.watchdogId) {
      clearInterval(ttsState.watchdogId);
      ttsState.watchdogId = null;
    }
  }

  function cancelSpeechOnly() {
    ttsState.sessionId += 1;
    if (ttsState.startDelayId) {
      clearTimeout(ttsState.startDelayId);
      ttsState.startDelayId = null;
    }
    stopTtsWatchdog();
    ttsState.activeUtterances = [];
    if (TTS_SUPPORTED) {
      try {
        window.speechSynthesis.cancel();
      } catch (e) {
        // Bỏ qua lỗi hủy
      }
    }
  }

  function acquireWakeLock() {
    if (
      typeof navigator === "undefined" ||
      !navigator.wakeLock ||
      typeof navigator.wakeLock.request !== "function"
    ) {
      return;
    }
    if (ttsState.wakeLock) return;
    try {
      navigator.wakeLock
        .request("screen")
        .then((sentinel) => {
          if (!ttsState.isPlaying) {
            if (sentinel && typeof sentinel.release === "function") sentinel.release().catch(() => {});
            return;
          }
          ttsState.wakeLock = sentinel;
          if (sentinel && typeof sentinel.addEventListener === "function") {
            sentinel.addEventListener("release", () => {
              if (ttsState.wakeLock === sentinel) ttsState.wakeLock = null;
            });
          }
        })
        .catch(() => {});
    } catch (e) {
      // Bỏ qua
    }
  }

  function releaseWakeLock() {
    const sentinel = ttsState.wakeLock;
    ttsState.wakeLock = null;
    if (sentinel && typeof sentinel.release === "function") {
      try {
        sentinel.release().catch(() => {});
      } catch (e) {
        // Bỏ qua
      }
    }
  }

  function formatSleepRemaining() {
    if (ttsState.sleepMode === "chapter") return "Hẹn: hết chương";
    if (!ttsState.sleepEndsAt || ttsState.sleepMode === "0") return "";
    const leftSec = Math.max(0, Math.ceil((ttsState.sleepEndsAt - Date.now()) / 1000));
    const mins = Math.floor(leftSec / 60);
    const secs = leftSec % 60;
    return "Tắt sau " + mins + ":" + String(secs).padStart(2, "0");
  }

  function setSleepMode(mode) {
    if (ttsState.sleepTimerId) {
      clearInterval(ttsState.sleepTimerId);
      ttsState.sleepTimerId = null;
    }
    ttsState.sleepMode = String(mode || "0");
    ttsState.sleepEndsAt = 0;

    if (ttsState.sleepMode !== "0" && ttsState.sleepMode !== "chapter") {
      const minutes = Number(ttsState.sleepMode);
      if (minutes > 0) {
        ttsState.sleepEndsAt = Date.now() + minutes * 60 * 1000;
        ttsState.sleepTimerId = setInterval(() => {
          if (!ttsState.sleepEndsAt) return;
          if (Date.now() >= ttsState.sleepEndsAt) {
            setSleepMode("0");
            if (ttsState.isPlaying) {
              cancelSpeechOnly();
              ttsState.isPlaying = false;
              ttsState.isPaused = true;
              ttsState.chunkIdx = 0;
              releaseWakeLock();
              ttsState.statusNote = "Đã tự dừng theo hẹn giờ";
              syncTtsUi();
            }
          } else {
            syncTtsUi();
          }
        }, 1000);
      }
    }
    syncTtsUi();
  }

  function syncTtsUi() {
    document.body.classList.toggle("tts-bar-open", ttsState.isOpen);
    document.body.classList.toggle("tts-active", ttsState.isOpen);
    const optsOpen = Boolean(ttsBarEl && !ttsBarEl.hidden && ttsOptionsPanelEl && !ttsOptionsPanelEl.hidden);
    document.body.classList.toggle("tts-options-open", optsOpen);

    if (ttsBarEl) ttsBarEl.hidden = !ttsState.isOpen;
    if (ttsUnsupportedEl) ttsUnsupportedEl.hidden = TTS_SUPPORTED;

    const total = ttsState.blocks.length;
    const curDisplay = total > 0 ? Math.min(ttsState.blockIdx + 1, total) : 0;
    const pct = total > 0 ? Math.round((curDisplay / total) * 100) : 0;
    if (ttsProgressEl) ttsProgressEl.style.width = pct + "%";

    if (ttsPlayIconEl) ttsPlayIconEl.textContent = ttsState.isPlaying ? "⏸" : "▶";
    if (ttsPlayLabelEl) {
      ttsPlayLabelEl.textContent = ttsState.isPlaying ? "Tạm Dừng" : ttsState.isPaused ? "Đọc Tiếp" : "Nghe";
    }

    const listenBtn = document.getElementById("btn-chapter-listen");
    const listenLabel = document.getElementById("btn-chapter-listen-label");
    const railTts = document.getElementById("rail-tts");
    if (listenBtn) listenBtn.classList.toggle("is-playing", ttsState.isPlaying);
    if (listenLabel) {
      listenLabel.textContent = ttsState.isPlaying ? "Đang Đọc..." : ttsState.isOpen && ttsState.isPaused ? "Tiếp Tục Nghe" : "Nghe Truyện";
    }
    if (railTts) railTts.classList.toggle("active", ttsState.isOpen);

    if (ttsStatusTitleEl) {
      const nov = getNovel(ttsState.novelSlug);
      ttsStatusTitleEl.textContent = ttsState.chapterNum
        ? "[" + nov.title + "] Ch." + ttsState.chapterNum + ": " + ttsState.chapterTitle
        : "Chế Độ Nghe Truyện";
    }
    if (ttsStatusSubEl) {
      if (ttsState.statusNote) {
        ttsStatusSubEl.textContent = ttsState.statusNote;
      } else {
        const v = getEffectiveVoice();
        const vName = v ? describeVoice(v).label : "Mặc định Tiếng Việt";
        const segText = total > 0 ? "Đoạn " + curDisplay + "/" + total : "Đang chuẩn bị nội dung...";
        const sleepTxt = formatSleepRemaining();
        ttsStatusSubEl.textContent = segText + " · " + vName + (sleepTxt ? " · " + sleepTxt : "");
      }
    }

    const rateStr = state.settings.ttsRate.toFixed(2).replace(/\.?0+$/, "") + "x";
    if (ttsBtnRateEl) ttsBtnRateEl.textContent = rateStr;
    if (ttsRateRangeEl) ttsRateRangeEl.value = String(state.settings.ttsRate);
    if (ttsRateValEl) ttsRateValEl.textContent = state.settings.ttsRate.toFixed(2) + "x";
    if (ttsPitchRangeEl) ttsPitchRangeEl.value = String(state.settings.ttsPitch);
    if (ttsPitchValEl) ttsPitchValEl.textContent = state.settings.ttsPitch.toFixed(2);

    document.querySelectorAll("#tts-preset-choices button").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.ttsPreset === (state.settings.ttsPreset || "natural"));
    });
    document.querySelectorAll("#tts-pause-choices button").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.ttsPause === (state.settings.ttsPauseMode || "smooth"));
    });
    document.querySelectorAll("#tts-autonext-choices button").forEach((btn) => {
      btn.classList.toggle("active", (btn.dataset.ttsAutonext === "on") === state.settings.ttsAutoNext);
    });
    document.querySelectorAll("#tts-autoscroll-choices button").forEach((btn) => {
      btn.classList.toggle("active", (btn.dataset.ttsAutoscroll === "on") === state.settings.ttsAutoScroll);
    });
    document.querySelectorAll("#tts-readlore-choices button").forEach((btn) => {
      btn.classList.toggle("active", (btn.dataset.ttsReadlore === "on") === state.settings.ttsReadLore);
    });
    document.querySelectorAll("#tts-sleep-choices button").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.ttsSleep === ttsState.sleepMode);
    });
  }

  function getNextSpeechItem() {
    const limit = getAdaptiveChunkLimit(getEffectiveVoice());
    while (ttsState.queueBlockIdx < ttsState.blocks.length) {
      if (!ttsState.queueChunks.length) {
        ttsState.queueChunks = splitIntoSpeechChunks(ttsState.blocks[ttsState.queueBlockIdx].text, limit);
        ttsState.queueChunkIdx = 0;
      }
      if (ttsState.queueChunkIdx < ttsState.queueChunks.length) {
        const item = {
          blockIdx: ttsState.queueBlockIdx,
          chunkIdx: ttsState.queueChunkIdx,
          text: ttsState.queueChunks[ttsState.queueChunkIdx]
        };
        ttsState.queueChunkIdx += 1;
        return item;
      }
      ttsState.queueBlockIdx += 1;
      ttsState.queueChunks = [];
      ttsState.queueChunkIdx = 0;
    }
    return null;
  }

  function ttsRecoverFromStall() {
    if (!ttsState.isPlaying || !TTS_SUPPORTED) return;
    const head = ttsState.activeUtterances[0];
    let targetBlock = head ? head.blockIdx : ttsState.blockIdx;
    let targetChunk = head ? head.chunkIdx : ttsState.chunkIdx;

    ttsState.stallRetries += 1;
    if (ttsState.stallRetries > 1) {
      ttsState.stallRetries = 0;
      targetChunk += 1;
      const limit = getAdaptiveChunkLimit(getEffectiveVoice());
      const curChunks =
        ttsState.blocks[targetBlock] ? splitIntoSpeechChunks(ttsState.blocks[targetBlock].text, limit) : [];
      if (targetChunk >= curChunks.length) {
        targetBlock += 1;
        targetChunk = 0;
      }
    } else if (!ttsState.fallbackVoice) {
      const curVoice = getEffectiveVoice();
      if (curVoice && !curVoice.localService) {
        const localVi = findLocalVietnameseVoice();
        if (localVi) {
          ttsState.fallbackVoice = localVi;
          ttsState.statusNote = "Giọng mạng phản hồi chậm — đã chuyển sang giọng nội bộ";
        }
      }
    }

    if (targetBlock >= ttsState.blocks.length) {
      finishChapterSpeech();
      return;
    }
    ttsStartPlayback({ blockIdx: targetBlock, chunkIdx: targetChunk });
  }

  function startTtsWatchdog() {
    stopTtsWatchdog();
    ttsState.watchdogId = setInterval(() => {
      if (!ttsState.isPlaying || !TTS_SUPPORTED) return;
      const now = Date.now();
      const head = ttsState.activeUtterances[0];
      const voice = getEffectiveVoice();

      if (
        isChromeDesktop() &&
        voice &&
        !voice.localService &&
        head &&
        head.startedAt &&
        now - head.startedAt > 10500 &&
        window.speechSynthesis.speaking &&
        !window.speechSynthesis.paused
      ) {
        try {
          window.speechSynthesis.pause();
          window.speechSynthesis.resume();
          head.startedAt = now;
        } catch (e) {
          // Bỏ qua
        }
      }

      if (
        !window.speechSynthesis.speaking &&
        !window.speechSynthesis.pending &&
        ttsState.activeUtterances.length > 0 &&
        now - ttsState.lastEnqueuedAt > 2800
      ) {
        ttsRecoverFromStall();
        return;
      }

      const len = head ? head.text.length : 180;
      const rate = Math.max(0.6, Number(state.settings.ttsRate) || 1.0);
      const expectedMs = Math.max(12000, Math.min(32000, (len / (9 * rate)) * 1000 + 8000));
      if (now - ttsState.lastProgressAt > expectedMs) {
        ttsRecoverFromStall();
      }
    }, 2500);
  }

  function pumpSpeechQueue(sid) {
    if (sid !== ttsState.sessionId || !ttsState.isPlaying) return;
    if (!TTS_SUPPORTED) {
      ttsState.isPlaying = false;
      ttsState.statusNote = "Trình duyệt chưa hỗ trợ đọc giọng nói trực tiếp";
      syncTtsUi();
      return;
    }
    if (
      currentNovelSlug !== ttsState.novelSlug ||
      currentChapterNum !== ttsState.chapterNum ||
      !ttsState.blocks.length
    ) {
      ttsState.isPlaying = false;
      stopTtsWatchdog();
      syncTtsUi();
      return;
    }

    while (ttsState.activeUtterances.length < TTS_PREQUEUE_DEPTH) {
      const item = getNextSpeechItem();
      if (!item) break;

      const selectedVoice = getEffectiveVoice();
      const utt = new SpeechSynthesisUtterance(item.text);
      utt.lang = selectedVoice && selectedVoice.lang ? selectedVoice.lang : "vi-VN";
      if (selectedVoice) utt.voice = selectedVoice;
      utt.rate = state.settings.ttsRate;
      utt.pitch = state.settings.ttsPitch;

      const entry = {
        utt: utt,
        blockIdx: item.blockIdx,
        chunkIdx: item.chunkIdx,
        text: item.text,
        startedAt: 0
      };
      const isHeadNow = ttsState.activeUtterances.length === 0;
      ttsState.activeUtterances.push(entry);
      ttsState.lastEnqueuedAt = Date.now();

      if (isHeadNow) {
        ttsState.blockIdx = item.blockIdx;
        ttsState.chunkIdx = item.chunkIdx;
        ttsState.lastProgressAt = Date.now();
        highlightSpeakingBlock(item.blockIdx);
        getProgress(ttsState.novelSlug).ttsMap[ttsState.chapterNum] = item.blockIdx;
        saveState();
        syncTtsUi();
      }

      utt.onstart = function () {
        if (sid !== ttsState.sessionId || !ttsState.isPlaying) return;
        const now = Date.now();
        entry.startedAt = now;
        ttsState.currentItemStartedAt = now;
        ttsState.lastProgressAt = now;
        ttsState.stallRetries = 0;
        ttsState.errorRetries = 0;
        ttsState.blockIdx = item.blockIdx;
        ttsState.chunkIdx = item.chunkIdx;
        highlightSpeakingBlock(item.blockIdx);
        getProgress(ttsState.novelSlug).ttsMap[ttsState.chapterNum] = item.blockIdx;
        saveState();
        syncTtsUi();
        if (ttsState.activeUtterances.length < TTS_PREQUEUE_DEPTH) {
          pumpSpeechQueue(sid);
        }
      };

      utt.onboundary = function () {
        if (sid === ttsState.sessionId) {
          ttsState.lastProgressAt = Date.now();
        }
      };

      utt.onend = function () {
        const pos = ttsState.activeUtterances.indexOf(entry);
        if (pos !== -1) ttsState.activeUtterances.splice(pos, 1);
        if (sid !== ttsState.sessionId || !ttsState.isPlaying) return;

        ttsState.lastProgressAt = Date.now();
        ttsState.stallRetries = 0;
        ttsState.errorRetries = 0;

        if (ttsState.activeUtterances.length > 0) {
          const nextHead = ttsState.activeUtterances[0];
          ttsState.blockIdx = nextHead.blockIdx;
          ttsState.chunkIdx = nextHead.chunkIdx;
          highlightSpeakingBlock(nextHead.blockIdx);
          getProgress(ttsState.novelSlug).ttsMap[ttsState.chapterNum] = nextHead.blockIdx;
          saveState();
          syncTtsUi();
        }

        if (ttsState.activeUtterances.length === 0 && ttsState.queueBlockIdx >= ttsState.blocks.length) {
          finishChapterSpeech();
          return;
        }
        pumpSpeechQueue(sid);
      };

      utt.onerror = function (ev) {
        const pos = ttsState.activeUtterances.indexOf(entry);
        if (pos !== -1) ttsState.activeUtterances.splice(pos, 1);
        if (sid !== ttsState.sessionId) return;

        const errCode = ev && ev.error ? String(ev.error) : "";
        if (errCode === "interrupted" || errCode === "canceled") return;

        const usedVoice = selectedVoice;
        if (usedVoice && !usedVoice.localService) {
          const localVi = findLocalVietnameseVoice();
          if (localVi && ttsState.fallbackVoice !== localVi) {
            ttsState.fallbackVoice = localVi;
            ttsState.statusNote = "Giọng mạng chập chờn — đã chuyển sang giọng nội bộ";
            ttsStartPlayback({ blockIdx: item.blockIdx, chunkIdx: item.chunkIdx, keepStatusNote: true });
            return;
          }
        }

        ttsState.errorRetries += 1;
        if (ttsState.errorRetries <= 3) {
          if (ttsState.activeUtterances.length === 0 && ttsState.queueBlockIdx >= ttsState.blocks.length) {
            finishChapterSpeech();
          } else {
            pumpSpeechQueue(sid);
          }
          return;
        }

        cancelSpeechOnly();
        ttsState.isPlaying = false;
        ttsState.isPaused = true;
        ttsState.chunkIdx = 0;
        releaseWakeLock();
        ttsState.statusNote = "Không thể phát giọng đọc trên thiết bị này";
        syncTtsUi();
      };

      try {
        window.speechSynthesis.speak(utt);
      } catch (e) {
        const pos = ttsState.activeUtterances.indexOf(entry);
        if (pos !== -1) ttsState.activeUtterances.splice(pos, 1);
        cancelSpeechOnly();
        ttsState.isPlaying = false;
        releaseWakeLock();
        ttsState.statusNote = "Trình duyệt chặn phát giọng nói";
        syncTtsUi();
        return;
      }
    }

    if (ttsState.activeUtterances.length === 0 && ttsState.queueBlockIdx >= ttsState.blocks.length) {
      finishChapterSpeech();
    }
  }

  function finishChapterSpeech() {
    const slug = ttsState.novelSlug;
    const nov = getNovel(slug);
    const chNum = ttsState.chapterNum;
    const sid = ttsState.sessionId;
    stopTtsWatchdog();
    ttsState.activeUtterances = [];
    ttsState.isPlaying = false;
    ttsState.isPaused = false;
    ttsState.chunkIdx = 0;
    ttsState.chunks = [];
    clearSpeechHighlight();

    const prog = getProgress(slug);
    if (prog.ttsMap[chNum] !== undefined) {
      delete prog.ttsMap[chNum];
      saveState();
    }

    if (ttsState.sleepMode === "chapter") {
      setSleepMode("0");
      releaseWakeLock();
      ttsState.statusNote = "Đã dừng theo hẹn giờ hết chương";
      syncTtsUi();
      return;
    }

    if (state.settings.ttsAutoNext && chNum < nov.chapters.length) {
      const nextNum = chNum + 1;
      ttsState.pendingAutoPlay = { slug: nov.slug, chapter: nextNum, blockIdx: 0 };
      ttsState.statusNote = "Chuẩn bị chuyển sang Chương " + nextNum + "...";
      syncTtsUi();
      setTimeout(() => {
        if (sid !== ttsState.sessionId || !ttsState.isOpen) return;
        if (currentNovelSlug === nov.slug && currentChapterNum === chNum) {
          window.location.hash = "#/doc/" + nov.slug + "/" + nextNum;
        }
      }, 900);
      return;
    }

    releaseWakeLock();
    ttsState.statusNote = "Đã đọc xong Chương " + chNum;
    syncTtsUi();
  }

  function ttsStartPlayback(opts) {
    const o = opts || {};
    if (
      !ttsState.blocks.length ||
      currentNovelSlug !== ttsState.novelSlug ||
      currentChapterNum !== ttsState.chapterNum
    ) {
      return;
    }
    if (!TTS_SUPPORTED) {
      ttsState.isOpen = true;
      ttsState.isPlaying = false;
      syncTtsUi();
      return;
    }

    const wasActive = Boolean(window.speechSynthesis.speaking || window.speechSynthesis.pending);
    cancelSpeechOnly();

    let startBlockIdx = typeof o.blockIdx === "number" ? o.blockIdx : ttsState.blockIdx;
    if (startBlockIdx >= ttsState.blocks.length || startBlockIdx < 0) {
      startBlockIdx = 0;
    }
    const startChunkIdx = typeof o.chunkIdx === "number" && o.chunkIdx >= 0 ? o.chunkIdx : 0;

    ttsState.blockIdx = startBlockIdx;
    ttsState.chunkIdx = startChunkIdx;
    ttsState.chunks = [];
    ttsState.queueBlockIdx = startBlockIdx;
    ttsState.queueChunkIdx = 0;
    ttsState.queueChunks = [];
    if (startChunkIdx > 0 && ttsState.blocks[startBlockIdx]) {
      const limit = getAdaptiveChunkLimit(getEffectiveVoice());
      const preChunks = splitIntoSpeechChunks(ttsState.blocks[startBlockIdx].text, limit);
      if (startChunkIdx < preChunks.length) {
        ttsState.queueChunks = preChunks;
        ttsState.queueChunkIdx = startChunkIdx;
      } else {
        ttsState.queueBlockIdx = startBlockIdx + 1;
        ttsState.blockIdx = ttsState.queueBlockIdx;
        ttsState.chunkIdx = 0;
      }
    }

    ttsState.isOpen = true;
    ttsState.isPlaying = true;
    ttsState.isPaused = false;
    if (!o.keepStatusNote) {
      ttsState.statusNote = "";
    }
    ttsState.lastEnqueuedAt = Date.now();
    ttsState.lastProgressAt = Date.now();
    ttsState.stallRetries = 0;
    ttsState.errorRetries = 0;

    acquireWakeLock();
    startTtsWatchdog();

    const sid = ttsState.sessionId;
    if (wasActive) {
      ttsState.startDelayId = setTimeout(() => {
        ttsState.startDelayId = null;
        if (sid === ttsState.sessionId && ttsState.isPlaying) {
          pumpSpeechQueue(sid);
        }
      }, 45);
    } else {
      pumpSpeechQueue(sid);
    }
  }

  function ttsPausePlayback() {
    cancelSpeechOnly();
    ttsState.isPlaying = false;
    ttsState.isPaused = true;
    ttsState.chunkIdx = 0;
    releaseWakeLock();
    syncTtsUi();
  }

  function ttsTogglePlayPause() {
    if (!ttsState.isOpen) return;
    if (ttsState.isPlaying) {
      ttsPausePlayback();
    } else {
      ttsStartPlayback();
    }
  }

  function ttsJumpToBlock(idx, autoPlay) {
    if (!ttsState.blocks.length) return;
    const clamped = Math.max(0, Math.min(ttsState.blocks.length - 1, idx));
    const shouldPlay = typeof autoPlay === "boolean" ? autoPlay : ttsState.isPlaying;
    cancelSpeechOnly();
    ttsState.blockIdx = clamped;
    ttsState.chunkIdx = 0;
    ttsState.chunks = [];
    ttsState.queueBlockIdx = clamped;
    ttsState.queueChunkIdx = 0;
    ttsState.queueChunks = [];
    ttsState.statusNote = "";
    highlightSpeakingBlock(clamped);
    getProgress(ttsState.novelSlug).ttsMap[ttsState.chapterNum] = clamped;
    saveState();
    if (shouldPlay) {
      ttsStartPlayback({ blockIdx: clamped, chunkIdx: 0 });
    } else {
      ttsState.isPlaying = false;
      ttsState.isPaused = true;
      syncTtsUi();
    }
  }

  function ttsTestVoice() {
    if (!TTS_SUPPORTED) return;
    const sample = "Kiếm quang xé gió giữa biển mây, Vương Chiêu Quân ngước mắt nhìn đỉnh Thiên Lâm Thành.";
    const wasPlaying = ttsState.isPlaying;
    if (wasPlaying) {
      ttsPausePlayback();
    } else {
      cancelSpeechOnly();
    }
    const utt = new SpeechSynthesisUtterance(sample);
    const v = getSelectedVoice();
    utt.lang = v && v.lang ? v.lang : "vi-VN";
    if (v) utt.voice = v;
    utt.rate = state.settings.ttsRate;
    utt.pitch = state.settings.ttsPitch;
    ttsState.statusNote = "Đang nghe thử: " + (v ? describeVoice(v).label : "Mặc định Tiếng Việt");
    syncTtsUi();
    utt.onend = function () {
      ttsState.statusNote = "";
      syncTtsUi();
    };
    utt.onerror = function () {
      ttsState.statusNote = "";
      syncTtsUi();
    };
    try {
      window.speechSynthesis.speak(utt);
    } catch (e) {
      ttsState.statusNote = "";
      syncTtsUi();
    }
  }

  function ttsCloseBar() {
    cancelSpeechOnly();
    setSleepMode("0");
    releaseWakeLock();
    clearSpeechHighlight();
    ttsState.isOpen = false;
    ttsState.isPlaying = false;
    ttsState.isPaused = false;
    ttsState.pendingAutoPlay = null;
    ttsState.fallbackVoice = null;
    ttsState.chunkIdx = 0;
    ttsState.chunks = [];
    ttsState.statusNote = "";
    if (ttsOptionsPanelEl) ttsOptionsPanelEl.hidden = true;
    if (ttsBtnExpandEl) {
      ttsBtnExpandEl.classList.remove("active");
      ttsBtnExpandEl.setAttribute("aria-expanded", "false");
    }
    syncTtsUi();
  }

  function ttsToggleOrOpenFromReader(novel, ch) {
    if (ttsState.isOpen && ttsState.novelSlug === novel.slug && ttsState.chapterNum === ch.num) {
      ttsTogglePlayPause();
      return;
    }
    const proseEl = document.getElementById("reader-prose-container");
    const stillLoading = Boolean(proseEl && proseEl.querySelector(".reader-loading"));
    const prog = getProgress(novel.slug);
    ttsState.isOpen = true;
    ttsState.novelSlug = novel.slug;
    ttsState.chapterNum = ch.num;
    ttsState.chapterTitle = ch.title;
    ttsState.fallbackVoice = null;
    refreshVoices();
    if (stillLoading) {
      const savedIdx = Number(prog.ttsMap[ch.num]);
      ttsState.pendingAutoPlay = {
        slug: novel.slug,
        chapter: ch.num,
        blockIdx: savedIdx > 0 ? savedIdx : 0
      };
      ttsState.statusNote = "Đang nạp nội dung chương để đọc...";
      syncTtsUi();
      return;
    }
    if (!ttsState.blocks.length) {
      ttsState.blocks = collectChapterBlocks(ch);
      const savedIdx = Number(prog.ttsMap[ch.num]);
      ttsState.blockIdx = savedIdx > 0 && savedIdx < ttsState.blocks.length ? savedIdx : 0;
    }
    ttsStartPlayback();
  }

  function onReaderProseReady(novel, ch) {
    if (currentNovelSlug !== novel.slug || currentChapterNum !== ch.num) return;
    const prog = getProgress(novel.slug);
    ttsState.novelSlug = novel.slug;
    ttsState.chapterNum = ch.num;
    ttsState.chapterTitle = ch.title;
    ttsState.blocks = collectChapterBlocks(ch);
    ttsState.chunkIdx = 0;
    ttsState.chunks = [];
    ttsState.queueBlockIdx = 0;
    ttsState.queueChunkIdx = 0;
    ttsState.queueChunks = [];
    ttsState.statusNote = "";

    const autoReq = ttsState.pendingAutoPlay;
    if (autoReq && autoReq.slug === novel.slug && autoReq.chapter === ch.num) {
      ttsState.pendingAutoPlay = null;
      ttsState.isOpen = true;
      ttsState.blockIdx = Math.max(0, Math.min(ttsState.blocks.length - 1, Number(autoReq.blockIdx) || 0));
      refreshVoices();
      ttsStartPlayback({ blockIdx: ttsState.blockIdx, chunkIdx: 0 });
      return;
    }

    if (ttsState.isOpen) {
      const savedIdx = Number(prog.ttsMap[ch.num]);
      ttsState.blockIdx = savedIdx > 0 && savedIdx < ttsState.blocks.length ? savedIdx : 0;
      ttsState.isPlaying = false;
      ttsState.isPaused = ttsState.blockIdx > 0;
      highlightSpeakingBlock(ttsState.blockIdx);
      syncTtsUi();
    } else {
      syncTtsUi();
    }
  }

  if (ttsBtnPlayEl) ttsBtnPlayEl.addEventListener("click", ttsTogglePlayPause);
  if (ttsBtnPrevEl) {
    ttsBtnPrevEl.addEventListener("click", () => ttsJumpToBlock(ttsState.blockIdx - 1, ttsState.isPlaying));
  }
  if (ttsBtnNextEl) {
    ttsBtnNextEl.addEventListener("click", () => ttsJumpToBlock(ttsState.blockIdx + 1, ttsState.isPlaying));
  }
  if (ttsBtnCloseEl) ttsBtnCloseEl.addEventListener("click", ttsCloseBar);
  if (ttsBtnExpandEl && ttsOptionsPanelEl) {
    ttsBtnExpandEl.addEventListener("click", () => {
      const nextHidden = !ttsOptionsPanelEl.hidden;
      ttsOptionsPanelEl.hidden = nextHidden;
      ttsBtnExpandEl.classList.toggle("active", !nextHidden);
      ttsBtnExpandEl.setAttribute("aria-expanded", nextHidden ? "false" : "true");
      if (!nextHidden) refreshVoices();
      syncTtsUi();
    });
  }
  if (ttsBtnRateEl) {
    ttsBtnRateEl.addEventListener("click", () => {
      const cur = state.settings.ttsRate;
      let nextIdx = TTS_RATES.findIndex((r) => r > cur + 0.01);
      if (nextIdx === -1) nextIdx = 0;
      state.settings.ttsRate = TTS_RATES[nextIdx];
      state.settings.ttsPreset = "custom";
      saveState();
      syncTtsUi();
      if (ttsState.isPlaying) ttsStartPlayback({ blockIdx: ttsState.blockIdx, chunkIdx: 0 });
    });
  }
  if (ttsVoiceSelectEl) {
    ttsVoiceSelectEl.addEventListener("change", (e) => {
      state.settings.ttsVoiceURI = e.target.value;
      state.settings.ttsPreset = "custom";
      ttsState.fallbackVoice = null;
      saveState();
      syncTtsUi();
      if (ttsState.isPlaying) ttsStartPlayback({ blockIdx: ttsState.blockIdx, chunkIdx: 0 });
    });
  }
  if (ttsBtnTestVoiceEl) {
    ttsBtnTestVoiceEl.addEventListener("click", ttsTestVoice);
  }
  if (ttsBtnReloadVoicesEl) {
    ttsBtnReloadVoicesEl.addEventListener("click", () => {
      refreshVoices();
    });
  }
  if (ttsRateRangeEl) {
    ttsRateRangeEl.addEventListener("input", (e) => {
      state.settings.ttsRate = Number(e.target.value) || 1.05;
      state.settings.ttsPreset = "custom";
      saveState();
      syncTtsUi();
    });
    ttsRateRangeEl.addEventListener("change", () => {
      if (ttsState.isPlaying) ttsStartPlayback({ blockIdx: ttsState.blockIdx, chunkIdx: 0 });
    });
  }
  if (ttsPitchRangeEl) {
    ttsPitchRangeEl.addEventListener("input", (e) => {
      state.settings.ttsPitch = Number(e.target.value) || 1.0;
      state.settings.ttsPreset = "custom";
      saveState();
      syncTtsUi();
    });
    ttsPitchRangeEl.addEventListener("change", () => {
      if (ttsState.isPlaying) ttsStartPlayback({ blockIdx: ttsState.blockIdx, chunkIdx: 0 });
    });
  }

  document.querySelectorAll("#tts-preset-choices button").forEach((btn) => {
    btn.addEventListener("click", () => {
      applyTtsPreset(btn.dataset.ttsPreset, ttsState.isPlaying);
    });
  });
  document.querySelectorAll("#tts-pause-choices button").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextMode = btn.dataset.ttsPause || "smooth";
      if (nextMode === state.settings.ttsPauseMode) return;
      state.settings.ttsPauseMode = nextMode;
      saveState();
      if (currentChapterNum !== null && currentNovelSlug) {
        const nov = getNovel(currentNovelSlug);
        const ch = nov.chapters.find((c) => c.num === currentChapterNum);
        if (ch) {
          ttsState.blocks = collectChapterBlocks(ch);
          ttsState.blockIdx = Math.min(ttsState.blockIdx, Math.max(0, ttsState.blocks.length - 1));
          if (ttsState.isPlaying) {
            ttsStartPlayback({ blockIdx: ttsState.blockIdx, chunkIdx: 0 });
          } else {
            highlightSpeakingBlock(ttsState.blockIdx);
          }
        }
      }
      syncTtsUi();
    });
  });

  document.querySelectorAll("#tts-autonext-choices button").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.settings.ttsAutoNext = btn.dataset.ttsAutonext === "on";
      saveState();
      syncTtsUi();
    });
  });
  document.querySelectorAll("#tts-autoscroll-choices button").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.settings.ttsAutoScroll = btn.dataset.ttsAutoscroll === "on";
      saveState();
      syncTtsUi();
    });
  });
  document.querySelectorAll("#tts-readlore-choices button").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextVal = btn.dataset.ttsReadlore === "on";
      if (nextVal === state.settings.ttsReadLore) return;
      const curEl = ttsState.blocks[ttsState.blockIdx] ? ttsState.blocks[ttsState.blockIdx].el : null;
      const wasPlaying = ttsState.isPlaying;
      state.settings.ttsReadLore = nextVal;
      saveState();
      if (currentChapterNum !== null && currentNovelSlug) {
        const nov = getNovel(currentNovelSlug);
        const ch = nov.chapters.find((c) => c.num === currentChapterNum);
        if (ch) {
          ttsState.blocks = collectChapterBlocks(ch);
          let nextIdx = 0;
          if (curEl) {
            const matchIdx = ttsState.blocks.findIndex((b) => b.el === curEl);
            if (matchIdx !== -1) nextIdx = matchIdx;
            else nextIdx = Math.min(ttsState.blockIdx, Math.max(0, ttsState.blocks.length - 1));
          }
          ttsState.blockIdx = nextIdx;
          ttsState.chunkIdx = 0;
          ttsState.chunks = [];
          if (wasPlaying) ttsStartPlayback({ blockIdx: nextIdx, chunkIdx: 0 });
          else highlightSpeakingBlock(ttsState.blockIdx);
        }
      }
      syncTtsUi();
    });
  });
  document.querySelectorAll("#tts-sleep-choices button").forEach((btn) => {
    btn.addEventListener("click", () => setSleepMode(btn.dataset.ttsSleep));
  });

  if (TTS_SUPPORTED) {
    refreshVoices();
    if (typeof window.speechSynthesis.addEventListener === "function") {
      window.speechSynthesis.addEventListener("voiceschanged", refreshVoices);
    } else {
      window.speechSynthesis.onvoiceschanged = refreshVoices;
    }
    [250, 800, 1800, 3500].forEach((ms) => {
      setTimeout(() => {
        if (!ttsState.voices.length) refreshVoices();
      }, ms);
    });
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && ttsState.isPlaying) {
      acquireWakeLock();
      if (TTS_SUPPORTED && window.speechSynthesis.paused && typeof window.speechSynthesis.resume === "function") {
        try {
          window.speechSynthesis.resume();
        } catch (e) {
          // Bỏ qua
        }
      }
    }
  });
  window.addEventListener("beforeunload", cancelSpeechOnly);
  window.addEventListener("pagehide", cancelSpeechOnly);

  if (typeof window !== "undefined") {
    window.__TTTL_TTS_API = {
      cleanForSpeech: cleanForSpeech,
      splitIntoSpeechChunks: splitIntoSpeechChunks,
      describeVoice: describeVoice,
      applyTtsPreset: applyTtsPreset,
      refreshVoices: refreshVoices,
      getState: () => ({
        isPlaying: ttsState.isPlaying,
        blockIdx: ttsState.blockIdx,
        chunkIdx: ttsState.chunkIdx,
        activeCount: ttsState.activeUtterances.length,
        fallbackVoice: ttsState.fallbackVoice ? ttsState.fallbackVoice.voiceURI : null,
        voiceURI: state.settings.ttsVoiceURI,
        rate: state.settings.ttsRate,
        pitch: state.settings.ttsPitch,
        preset: state.settings.ttsPreset,
        pauseMode: state.settings.ttsPauseMode
      })
    };
  }

  /* =========================================================================
     Chatbot Thiên Đạo Thánh Linh
     ========================================================================= */
  const chatbotFabEl = document.getElementById("chatbot-fab");
  const chatbotPanelEl = document.getElementById("chatbot-panel");
  const chatbotCloseEl = document.getElementById("chatbot-close");
  const chatbotSelectEl = document.getElementById("chatbot-novel-select");
  const chatbotSpoilerEl = document.getElementById("chatbot-spoiler-toggle");
  const chatbotMessagesEl = document.getElementById("chatbot-messages");
  const chatbotChipsEl = document.getElementById("chatbot-chips");
  const chatbotFormEl = document.getElementById("chatbot-form");
  const chatbotInputEl = document.getElementById("chatbot-input");

  const CHATBOT_TIER_LABELS = {
    chinh: "Nhân Vật Chính",
    "co-nhan": "Cố Nhân / Hào Kiệt",
    phu: "Nhân Vật Phụ",
    "phan-dien": "Phản Diện",
    "qua-duong": "Khách Qua Đường",
    "quy-tac": "Quy Tắc & Ngoại Trang"
  };

  const CHATBOT_NOVEL_NAMES = {
    "truyen-ky-thanh-linh": "Truyền Kỳ Thánh Linh",
    "hoang-to": "Hoang Tổ",
    "to-long": "Tổ Long"
  };

  const CHATBOT_QUICK_CHIPS = {
    "truyen-ky-thanh-linh": [
      "Vương Chiêu Quân",
      "7 giai phục trang",
      "Thạch Cửu Trọng",
      "Quy tắc Tam Giới",
      "Chương 72",
      "Lâm Thanh Huyền",
      "Công Tôn Kiệt",
      "Huyết Vô Dạ"
    ],
    "hoang-to": [
      "Không Minh",
      "12 cảnh giới Hoang Tổ",
      "Thẩm Thanh Y",
      "Thiết Sơn",
      "Mặc Thương",
      "Huyết Lệ Đan",
      "Chương 1"
    ],
    "to-long": [
      "Tổ Long (Ngao Thương Khung)",
      "Huyền Cốt Long Thánh",
      "Thái Cổ Đạo Thụ",
      "Đại Kiếp Long Tộc"
    ],
    all: [
      "Vương Chiêu Quân",
      "Không Minh",
      "Tổ Long (Ngao Thương Khung)",
      "Quy tắc Tam Giới",
      "7 giai phục trang"
    ]
  };

  let chatbotGreeted = false;

  function renderChatbotChips(scope) {
    if (!chatbotChipsEl) return;
    const list = CHATBOT_QUICK_CHIPS[scope] || CHATBOT_QUICK_CHIPS.all;
    chatbotChipsEl.innerHTML = list
      .map(
        (label) =>
          '<button type="button" class="chatbot-chip" data-chat-ask="' +
          escHtml(label) +
          '">' +
          escHtml(label) +
          "</button>"
      )
      .join("");
  }

  function appendChatbotBubble(html, isUser) {
    if (!chatbotMessagesEl) return;
    const div = document.createElement("div");
    div.className = "chatbot-msg " + (isUser ? "is-user" : "is-bot");
    div.innerHTML = html;
    chatbotMessagesEl.appendChild(div);
    chatbotMessagesEl.scrollTop = chatbotMessagesEl.scrollHeight;
  }

  function greetChatbot(scope) {
    const label = CHATBOT_NOVEL_NAMES[scope] || "Toàn Bộ Vũ Trụ (Cả 3 Bộ)";
    appendChatbotBubble(
      "<p style='margin:0'><strong>Thiên Đạo Thánh Linh</strong> đã mở sổ mệnh của bộ <strong>" +
        escHtml(label) +
        "</strong>. Bạn muốn tra cứu tên nhân vật chính, nhân vật phụ, khách qua đường, quy tắc tu tiên hay danh sách nhân vật xuất hiện tại một số chương (ví dụ: <em>Chương 72</em>)?</p>",
      false
    );
    chatbotGreeted = true;
  }

  function openChatbot(prefillNovel, prefillQuery) {
    if (!chatbotPanelEl) return;
    closeAllOverlays();
    if (mobileNavEl) mobileNavEl.hidden = true;
    chatbotPanelEl.hidden = false;
    if (chatbotSelectEl && prefillNovel) {
      const hasOpt = Array.from(chatbotSelectEl.options).some((o) => o.value === prefillNovel);
      if (hasOpt) chatbotSelectEl.value = prefillNovel;
    }
    const scope = chatbotSelectEl ? chatbotSelectEl.value : DEFAULT_SLUG;
    renderChatbotChips(scope);
    if (!chatbotGreeted) {
      greetChatbot(scope);
    }
    if (prefillQuery) {
      if (chatbotInputEl) chatbotInputEl.value = prefillQuery;
      handleChatbotQuery(prefillQuery, scope);
    } else if (chatbotInputEl) {
      setTimeout(() => chatbotInputEl.focus(), 30);
    }
  }

  function closeChatbot() {
    if (chatbotPanelEl) chatbotPanelEl.hidden = true;
  }

  function renderChatbotEntryCard(entry, novelSlug, showNovelBadge) {
    const hideSpoiler = Boolean(chatbotSpoilerEl && chatbotSpoilerEl.checked);
    const isSpoilerTier = entry.tier !== "quy-tac";
    const tierLabel = CHATBOT_TIER_LABELS[entry.tier] || "Hồ Sơ";
    const novelLabel = CHATBOT_NOVEL_NAMES[novelSlug] || novelSlug;
    const isReadableNovel = novelSlug === "truyen-ky-thanh-linh" || novelSlug === "hoang-to";

    let html = '<div class="chatbot-card-head"><strong>' + escHtml(entry.name) + "</strong>";
    html += '<span class="chatbot-tier-badge">' + escHtml(tierLabel) + "</span>";
    if (showNovelBadge) {
      html += '<span class="chatbot-tier-badge">' + escHtml(novelLabel) + "</span>";
    }
    html += "</div>";

    if (entry.role || entry.realm) {
      html +=
        '<div class="chatbot-section"><span class="chatbot-section-label">Thân phận:</span> ' +
        escHtml(entry.role || "Nhân vật trong truyện") +
        (entry.realm ? " · <em>" + escHtml(entry.realm) + "</em>" : "") +
        "</div>";
    }
    if (entry.appearance) {
      html +=
        '<div class="chatbot-section"><span class="chatbot-section-label">Ngoại trang / Diện mạo:</span> ' +
        escHtml(entry.appearance) +
        "</div>";
    }
    if (entry.info) {
      html +=
        '<div class="chatbot-section"><span class="chatbot-section-label">Thông tin:</span> ' +
        escHtml(entry.info) +
        "</div>";
    }
    if (entry.journey) {
      html +=
        '<div class="chatbot-section"><span class="chatbot-section-label">Hành trình:</span> ' +
        escHtml(entry.journey) +
        "</div>";
    }
    if (entry.ending) {
      if (hideSpoiler && isSpoilerTier) {
        html +=
          '<div class="chatbot-spoiler-masked">Kết cục đang được ẩn (tắt mục "Ẩn tiết lộ kết cục" phía trên để xem).</div>';
      } else {
        html +=
          '<div class="chatbot-section"><span class="chatbot-section-label">Kết cục:</span> ' +
          escHtml(entry.ending) +
          "</div>";
      }
    }

    const chList = Array.isArray(entry.chapters) ? entry.chapters.slice(0, 6) : [];
    if (chList.length > 0 && isReadableNovel) {
      html += '<div class="chatbot-card-links">';
      chList.forEach((ch) => {
        html +=
          '<a href="#/doc/' +
          escHtml(novelSlug) +
          "/" +
          ch +
          '" class="chatbot-ch-btn">Đọc Ch. ' +
          ch +
          "</a>";
      });
      html += "</div>";
    } else if (novelSlug === "to-long") {
      html +=
        '<div class="chatbot-card-links"><a href="#/sap-ra-mat/to-long" class="chatbot-ch-btn">Mở Hồ Sơ Tổ Long →</a></div>';
    }
    return html;
  }

  function scoreChatbotItem(item, normQ, qWords) {
    const normName = normalizeVi(item.name || "");
    const aliases = Array.isArray(item.aliases) ? item.aliases.map((a) => normalizeVi(a)) : [];
    let score = 0;

    if (normName === normQ || aliases.includes(normQ)) {
      score += item.tier === "chinh" || item.tier === "co-nhan" || item.tier === "quy-tac" ? 220 : 170;
    } else if (normName.includes(normQ) || aliases.some((a) => a.includes(normQ))) {
      score += 120;
    }

    const hayInfo = normalizeVi(
      (item.role || "") + " " + (item.appearance || "") + " " + (item.info || "") + " " + (item.journey || "")
    );
    if (hayInfo.includes(normQ)) score += 65;

    let wordHits = 0;
    qWords.forEach((w) => {
      if (w.length < 2) return;
      if (normName.includes(w) || aliases.some((a) => a.includes(w))) {
        score += 24;
        wordHits += 1;
      } else if (hayInfo.includes(w)) {
        score += 8;
        wordHits += 1;
      }
    });

    if (score === 0 || (qWords.length >= 2 && wordHits === 0)) return 0;
    if (item.category !== "quy-tac" && (item.tier === "chinh" || item.tier === "co-nhan" || item.tier === "quy-tac")) {
      score += 15;
    }
    return score;
  }

  function handleChatbotQuery(rawText, explicitScope) {
    const text = String(rawText || "").trim();
    if (!text) return;
    const scope = explicitScope || (chatbotSelectEl ? chatbotSelectEl.value : DEFAULT_SLUG);

    appendChatbotBubble("<p style='margin:0'>" + escHtml(text) + "</p>", true);
    if (chatbotInputEl) chatbotInputEl.value = "";

    ensureChatbotLoaded(scope)
      .then((loaded) => {
        const dbMap =
          scope === "all"
            ? loaded
            : { [scope]: loaded };

        const chMatch = text.match(/^(?:ch(?:ương|uong|\.)?\s*)?(\d{1,4})$/i);
        if (chMatch) {
          const chNum = Number(chMatch[1]);
          const chKey = String(chNum);
          const blocks = [];
          Object.keys(dbMap).forEach((slug) => {
            const db = dbMap[slug];
            if (!db || !db.byChapter || !db.byChapter[chKey]) return;
            const ids = db.byChapter[chKey];
            const indexById = {};
            (db.curated || []).forEach((it) => {
              indexById[it.id] = it;
            });
            (db.extracted || []).forEach((it) => {
              indexById[it.id] = it;
            });
            const items = ids.map((id) => indexById[id]).filter(Boolean);
            if (!items.length) return;
            const curatedItems = items.filter((it) => it.tier !== "phu" && it.tier !== "qua-duong");
            const minorItems = items.filter((it) => it.tier === "phu" || it.tier === "qua-duong");
            let sec =
              "<p style='margin:0 0 6px'><strong>" +
              escHtml(CHATBOT_NOVEL_NAMES[slug] || slug) +
              " — Chương " +
              chNum +
              "</strong> (" +
              items.length +
              " hồ sơ góp mặt):</p>";
            if (curatedItems.length) {
              sec += '<div class="chatbot-section"><span class="chatbot-section-label">Nhân vật cốt lõi &amp; Quy tắc:</span></div><div class="chatbot-card-links">';
              curatedItems.slice(0, 10).forEach((it) => {
                sec +=
                  '<button type="button" class="chatbot-chip" data-chat-ask="' +
                  escHtml(it.name) +
                  '">' +
                  escHtml(it.name) +
                  "</button>";
              });
              sec += "</div>";
            }
            if (minorItems.length) {
              sec += '<div class="chatbot-section" style="margin-top:8px"><span class="chatbot-section-label">Nhân vật phụ &amp; Khách qua đường:</span></div><div class="chatbot-card-links">';
              minorItems.slice(0, 10).forEach((it) => {
                sec +=
                  '<button type="button" class="chatbot-chip" data-chat-ask="' +
                  escHtml(it.name) +
                  '">' +
                  escHtml(it.name) +
                  "</button>";
              });
              sec += "</div>";
            }
            if (slug !== "to-long") {
              sec +=
                '<div class="chatbot-card-links" style="margin-top:8px"><a href="#/doc/' +
                escHtml(slug) +
                "/" +
                chNum +
                '" class="chatbot-ch-btn">Đọc ngay Chương ' +
                chNum +
                " →</a></div>";
            }
            blocks.push(sec);
          });

          if (blocks.length) {
            appendChatbotBubble(blocks.join('<hr style="border:none;border-top:1px solid var(--border);margin:10px 0">'), false);
          } else {
            appendChatbotBubble(
              "<p style='margin:0'>Thiên Đạo chưa ghi nhận Chương " +
                chNum +
                " trong bộ truyện đang chọn. Thử đổi sang bộ khác hoặc chọn số chương hợp lệ.</p>",
              false
            );
          }
          return;
        }

        const normQ = normalizeVi(text);
        const qWords = normQ.split(/\s+/).filter(Boolean);
        const ranked = [];

        Object.keys(dbMap).forEach((slug) => {
          const db = dbMap[slug];
          if (!db) return;
          const allEntries = [].concat(db.curated || [], db.extracted || []);
          allEntries.forEach((it) => {
            const sc = scoreChatbotItem(it, normQ, qWords);
            if (sc > 0) {
              ranked.push({ score: sc, slug: slug, item: it });
            }
          });
        });

        ranked.sort((a, b) => b.score - a.score);
        if (!ranked.length) {
          appendChatbotBubble(
            "<p style='margin:0'>Thiên Đạo chưa tìm thấy hồ sơ khớp với <strong>" +
              escHtml(text) +
              "</strong> trong bộ đang chọn. Bạn hãy thử gõ rõ họ tên (vd: <em>Vương Chiêu Quân</em>, <em>Không Minh</em>, <em>Công Tôn Kiệt</em>), gõ <em>Chương 72</em>, hoặc đổi bộ truyện sang <strong>Toàn Bộ Vũ Trụ</strong>.</p>",
            false
          );
          return;
        }

        const top = ranked.slice(0, 3);
        const htmlOut = top
          .map((hit) => renderChatbotEntryCard(hit.item, hit.slug, scope === "all"))
          .join('<hr style="border:none;border-top:1px solid var(--border);margin:10px 0">');
        appendChatbotBubble(htmlOut, false);
      })
      .catch(() => {
        appendChatbotBubble(
          "<p style='margin:0'>Không tải được sổ mệnh của bộ truyện này. Vui lòng thử lại.</p>",
          false
        );
      });
  }

  if (chatbotFabEl) {
    chatbotFabEl.addEventListener("click", () => {
      if (chatbotPanelEl && !chatbotPanelEl.hidden) {
        closeChatbot();
      } else {
        openChatbot(currentNovelSlug || state.activeNovel || DEFAULT_SLUG);
      }
    });
  }
  if (chatbotCloseEl) {
    chatbotCloseEl.addEventListener("click", closeChatbot);
  }
  const navOpenChatbotEl = document.getElementById("nav-open-chatbot");
  if (navOpenChatbotEl) {
    navOpenChatbotEl.addEventListener("click", () => {
      openChatbot(currentNovelSlug || state.activeNovel || DEFAULT_SLUG);
    });
  }
  const mobileOpenChatbotEl = document.getElementById("mobile-open-chatbot");
  if (mobileOpenChatbotEl) {
    mobileOpenChatbotEl.addEventListener("click", () => {
      openChatbot(currentNovelSlug || state.activeNovel || DEFAULT_SLUG);
    });
  }
  const footerOpenChatbotEl = document.getElementById("footer-open-chatbot");
  if (footerOpenChatbotEl) {
    footerOpenChatbotEl.addEventListener("click", () => {
      openChatbot(currentNovelSlug || state.activeNovel || DEFAULT_SLUG);
    });
  }
  if (chatbotSelectEl) {
    chatbotSelectEl.addEventListener("change", () => {
      const scope = chatbotSelectEl.value;
      renderChatbotChips(scope);
      greetChatbot(scope);
    });
  }
  if (chatbotFormEl) {
    chatbotFormEl.addEventListener("submit", (e) => {
      e.preventDefault();
      handleChatbotQuery(chatbotInputEl ? chatbotInputEl.value : "");
    });
  }
  if (chatbotPanelEl) {
    chatbotPanelEl.addEventListener("click", (e) => {
      const askBtn = e.target.closest("[data-chat-ask]");
      if (askBtn) {
        handleChatbotQuery(askBtn.dataset.chatAsk);
        return;
      }
      if (e.target.closest("a.chatbot-ch-btn")) {
        if (window.innerWidth <= 760) closeChatbot();
      }
    });
  }

  document.addEventListener("click", (e) => {
    const openBtn = e.target.closest("[data-open-chatbot]");
    if (openBtn) {
      openChatbot(openBtn.dataset.openChatbot || DEFAULT_SLUG, openBtn.dataset.chatAsk || "");
      return;
    }
    const libBtn = e.target.closest("[data-library-filter]");
    if (libBtn) {
      libraryFilter = libBtn.dataset.libraryFilter || "all";
      renderLibraryPage();
    }
  });

  if (typeof window !== "undefined") {
    window.__TTTL_CHATBOT_API = {
      openChatbot: openChatbot,
      handleChatbotQuery: handleChatbotQuery,
      ensureChatbotLoaded: ensureChatbotLoaded
    };
  }

  applySettings();
  updateHeaderLinks();
  handleRoute();
})();
