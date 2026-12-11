(function () {
  "use strict";

  const CATALOG = window.TTTL_CATALOG;
  window.TTTL_PARTS = window.TTTL_PARTS || {};
  const STORAGE_KEY = "tttl_reader_state_v1";
  const ASSET_VERSION = "20261211";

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
    ttsRate: 1.0,
    ttsPitch: 1.0,
    ttsAutoNext: true,
    ttsAutoScroll: true,
    ttsReadLore: false
  };

  let state = loadState();
  let currentChapterNum = null;
  let searchScope = "all";
  let homeActiveTab = "intro";
  let homeVolumeFilter = 0;
  let homePartFilter = 0;
  let homeChapterQuery = "";
  let homeGlossaryQuery = "";

  const pendingParts = {};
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

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          lastChapter: Number(parsed.lastChapter) || 1,
          readChapters: Array.isArray(parsed.readChapters) ? parsed.readChapters : [],
          bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
          scrollMap: parsed.scrollMap && typeof parsed.scrollMap === "object" ? parsed.scrollMap : {},
          ttsMap: parsed.ttsMap && typeof parsed.ttsMap === "object" ? parsed.ttsMap : {},
          settings: Object.assign({}, DEFAULT_SETTINGS, parsed.settings || {})
        };
      }
    } catch (e) {
      // Ignore storage errors
    }
    return {
      lastChapter: 1,
      readChapters: [],
      bookmarks: [],
      scrollMap: {},
      ttsMap: {},
      settings: Object.assign({}, DEFAULT_SETTINGS)
    };
  }

  function saveState() {
    try {
      if (state.ttsMap && typeof state.ttsMap === "object") {
        const keys = Object.keys(state.ttsMap);
        if (keys.length > 50) {
          const dropCount = keys.length - 50;
          for (let i = 0; i < dropCount; i++) {
            delete state.ttsMap[keys[i]];
          }
        }
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      // Ignore quota errors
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

  function ensurePartLoaded(partNum) {
    if (window.TTTL_PARTS[partNum]) {
      return Promise.resolve(window.TTTL_PARTS[partNum]);
    }
    if (!pendingParts[partNum]) {
      const pad = String(partNum).padStart(2, "0");
      pendingParts[partNum] = loadScriptOnce("data/parts/part-" + pad + ".js?v=" + ASSET_VERSION).then(
        () => window.TTTL_PARTS[partNum]
      );
    }
    return pendingParts[partNum];
  }

  function ensureLoreLoaded() {
    if (window.TTTL_LORE) {
      return Promise.resolve(window.TTTL_LORE);
    }
    if (!pendingLore) {
      pendingLore = loadScriptOnce("data/lore-data.js?v=" + ASSET_VERSION).then(() => window.TTTL_LORE);
    }
    return pendingLore;
  }

  function ensureAllPartsLoaded(onProgress) {
    if (deepAllPromise) return deepAllPromise;
    const total = CATALOG.parts.length;
    let done = 0;
    const jobs = CATALOG.parts.map((p) =>
      ensurePartLoaded(p.num).then(() => {
        done++;
        if (onProgress) onProgress(done, total);
      })
    );
    deepAllPromise = Promise.all(jobs);
    return deepAllPromise;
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
    const ch = state.lastChapter || 1;
    if (contBtn) {
      contBtn.href = "#/doc/" + ch;
      contBtn.textContent = state.readChapters.length > 0 ? "Đọc Tiếp (Ch." + ch + ")" : "Đọc Tiếp";
    }
    if (mobCont) {
      mobCont.href = "#/doc/" + ch;
      mobCont.textContent = "Đọc Tiếp (Chương " + ch + ")";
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

  function renderTocDrawer(filterText) {
    const listEl = document.getElementById("drawer-toc-list");
    const progEl = document.getElementById("drawer-toc-progress");
    if (!listEl) return;
    progEl.textContent =
      "Đã đọc " +
      state.readChapters.length +
      "/" +
      CATALOG.chapters.length +
      " chương · " +
      CATALOG.meta.totalWords.toLocaleString("vi-VN") +
      " từ";

    const q = normalizeVi(filterText || "");
    const partsByNum = {};
    CATALOG.parts.forEach((p) => {
      partsByNum[p.num] = p;
    });

    let html = "";
    let lastPart = 0;
    CATALOG.chapters.forEach((ch) => {
      const match =
        !q ||
        String(ch.num).includes(q) ||
        normalizeVi("Chuong " + ch.num + " " + ch.title).includes(q);
      if (!match) return;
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
      if (currentChapterNum === ch.num) cls.push("is-current");
      if (state.readChapters.includes(ch.num)) cls.push("is-read");
      html +=
        '<a href="#/doc/' +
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
    if (currentChapterNum) {
      const curLink = listEl.querySelector(".is-current");
      if (curLink) curLink.scrollIntoView({ block: "center" });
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
      .map((bm) => {
        return (
          '<div class="bookmark-row">' +
          '<a href="#/doc/' +
          bm.chapter +
          '" data-close-bm>' +
          "<strong>Chương " +
          bm.chapter +
          ": " +
          escHtml(bm.title) +
          "</strong>" +
          "<span>Lưu lúc " +
          escHtml(bm.savedAt || "") +
          "</span>" +
          "</a>" +
          '<button type="button" class="btn btn-outline btn-sm" data-del-bm="' +
          bm.chapter +
          '">Xóa</button>' +
          "</div>"
        );
      })
      .join("");
  }

  function toggleBookmark(ch) {
    const exists = state.bookmarks.some((b) => b.chapter === ch.num);
    if (exists) {
      state.bookmarks = state.bookmarks.filter((b) => b.chapter !== ch.num);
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
    const active = state.bookmarks.some((b) => b.chapter === ch.num);
    if (bmBtn) {
      bmBtn.textContent = active ? "Đã Đánh Dấu" : "Đánh Dấu Trang";
      bmBtn.classList.toggle("active", active);
    }
    if (railBm) railBm.classList.toggle("active", active);
  }

  function getPartsLookup() {
    const map = {};
    CATALOG.parts.forEach((p) => {
      map[p.num] = p;
    });
    return map;
  }

  function renderPartListMarkup(volFilter, partFilter, queryText) {
    const partsMap = getPartsLookup();
    const q = normalizeVi(queryText || "");
    const byPart = {};
    CATALOG.chapters.forEach((ch) => {
      if (volFilter && ch.volume !== volFilter) return;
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
        const pMeta = partsMap[pNum] || { num: pNum, volume: Math.ceil(pNum / 10), title: "", note: "" };
        const itemsHtml = byPart[pNum]
          .map((ch) => {
            const cls = ["chapter-item"];
            if (state.readChapters.includes(ch.num)) cls.push("is-read");
            if (state.lastChapter === ch.num) cls.push("is-current");
            return (
              '<a href="#/doc/' +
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
              (state.readChapters.includes(ch.num) ? "✓ · " : "") +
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

  function renderGlossaryCards(queryText) {
    const q = normalizeVi(queryText || "");
    const filtered = CATALOG.glossary.filter((g) => {
      if (!q) return true;
      return normalizeVi(g.title + " " + g.bodyText).includes(q);
    });
    if (filtered.length === 0) {
      return '<div class="search-empty">Không có mục chú giải nào khớp từ khóa.</div>';
    }
    return (
      '<div class="glossary-grid">' +
      filtered
        .map((g) => {
          return (
            '<article class="glossary-card">' +
            '<div class="glossary-card-head">' +
            "<h4>" +
            escHtml(g.title) +
            "</h4>" +
            '<a href="#/doc/' +
            g.chapterNum +
            '" class="glossary-ch-link">Chương ' +
            g.chapterNum +
            " →</a>" +
            "</div>" +
            '<div class="glossary-card-body">' +
            g.bodyHtml +
            "</div>" +
            "</article>"
          );
        })
        .join("") +
      "</div>"
    );
  }

  function renderVolumeAndPartPills(volFilter, partFilter, attrVol, attrPart) {
    const volPills =
      '<div class="vol-pills">' +
      '<button type="button" class="vol-pill ' +
      (volFilter === 0 ? "active" : "") +
      '" ' +
      attrVol +
      '="0">Tất Cả (' +
      CATALOG.meta.totalChapters +
      " Ch.)</button>" +
      CATALOG.volumes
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

    const visibleParts = CATALOG.parts.filter((p) => !volFilter || p.volume === volFilter);
    const partPills =
      '<div class="part-pills">' +
      '<button type="button" class="part-pill ' +
      (partFilter === 0 ? "active" : "") +
      '" ' +
      attrPart +
      '="0">Mọi Phần</button>' +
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

  /* VIEW 0: PORTAL HOME (#/) — Tác Phẩm Đầu Tay + 2 Poster Dự Án Mới */
  function renderPortalHome() {
    setActiveNav("portal");
    currentChapterNum = null;
    readProgressEl.style.width = "0%";
    document.title = "Thánh Linh Thư Viện — Truyền Kỳ Thánh Linh & Vũ Trụ Tiên Hiệp";

    const m = CATALOG.meta;
    const resumeCh = state.lastChapter || 1;
    const hasProgress = state.readChapters.length > 0 || resumeCh > 1;
    const latestSix = CATALOG.chapters.slice(-6).reverse();
    const upcoming = CATALOG.upcomingNovels || [];

    const latestLinksHtml = latestSix
      .map(
        (c) =>
          '<a href="#/doc/' +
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
          '<a href="#/sap-ra-mat/' +
          escHtml(u.slug) +
          '" class="btn btn-outline btn-sm">Xem Tiết Lộ Dự Án →</a>' +
          "</div>" +
          "</article>"
      )
      .join("");

    appRoot.innerHTML =
      '<section class="portal-masthead">' +
      '<div class="portal-masthead-copy">' +
      "<h1>Thánh Linh Thư Viện</h1>" +
      "<p>Cổng đọc tiểu thuyết Tiên Hiệp thuần Việt liền mạch, kết nối chặt chẽ các tầng vị diện và kỷ nguyên trong đại vũ trụ Thánh Linh.</p>" +
      "</div>" +
      '<div class="portal-masthead-stats">' +
      '<div class="portal-stat-box"><strong>' +
      m.totalChapters +
      "</strong><span>Chương đã đăng</span></div>" +
      '<div class="portal-stat-box"><strong>' +
      (m.totalWords / 1000000).toFixed(2).replace(".", ",") +
      " Tr</strong><span>Tổng số từ</span></div>" +
      '<div class="portal-stat-box"><strong>3 Bộ</strong><span>Tác phẩm chung vũ trụ</span></div>' +
      "</div>" +
      "</section>" +
      '<div class="section-heading"><h2>Tiểu Thuyết Đầu Tay · Tác Phẩm Số 01</h2><a href="#/truyen/truyen-ky-thanh-linh">Mở trang truyện &amp; mục lục 500 chương →</a></div>' +
      '<section class="book-card">' +
      '<div class="book-cover-wrap"><a href="#/truyen/truyen-ky-thanh-linh"><img src="assets/cover.jpg" alt="Bìa sách Truyền Kỳ Thánh Linh" class="book-cover"></a></div>' +
      "<div>" +
      '<span class="debut-ribbon">Tiểu Thuyết Đầu Tay · Đang Phát Hành (' +
      m.totalChapters +
      "/" +
      m.plannedChapters.toLocaleString("vi-VN") +
      " Chương)</span>" +
      '<h2 class="book-title"><a href="#/truyen/truyen-ky-thanh-linh">' +
      escHtml(m.title) +
      "</a></h2>" +
      '<p class="book-subtitle">Quyển 1 → Quyển 5: Phàm Trần Khởi Mạch tới Thượng Giới Phong Vân</p>' +
      '<div class="book-tags">' +
      '<span class="tag-pill">Nhân vật chính: ' +
      escHtml(m.protagonist) +
      "</span>" +
      '<span class="tag-pill">Đạo lữ: ' +
      escHtml(m.heroine) +
      "</span>" +
      '<span class="tag-pill">' +
      m.totalWords.toLocaleString("vi-VN") +
      " từ</span>" +
      '<span class="tag-pill">' +
      m.totalGlossary +
      " Chú Giải Tiên Vực</span>" +
      "</div>" +
      '<div class="book-actions">' +
      '<a href="#/doc/' +
      resumeCh +
      '" class="btn btn-primary">' +
      (hasProgress ? "Đọc Tiếp Chương " + resumeCh : "Đọc Từ Chương 1") +
      "</a>" +
      '<a href="#/truyen/truyen-ky-thanh-linh" class="btn btn-outline">Chi Tiết &amp; 5 Quyển</a>' +
      '<a href="#/muc-luc" class="btn btn-outline">Mục Lục 500 Chương</a>' +
      "</div>" +
      '<div class="latest-ch-grid">' +
      latestLinksHtml +
      "</div>" +
      "</div>" +
      "</section>" +
      '<div class="section-heading"><h2>Dự Án Sắp Ra Mắt · Tiết Lộ Vũ Trụ Mới</h2><a href="#/sap-ra-mat">Xem trang tổng hợp dự án →</a></div>' +
      '<section class="poster-grid">' +
      postersHtml +
      "</section>" +
      '<div class="section-heading"><h2>Bản Đồ Liên Kết Vũ Trụ Thánh Linh</h2><span>Ba tác phẩm · Một mạch cội nguồn</span></div>' +
      '<section class="universe-grid">' +
      '<article class="universe-node">' +
      '<div class="universe-era">Vị Diện Lớn Hơn · Khởi Nguồn</div>' +
      "<h4>Hoang Tổ (Không Minh)</h4>" +
      "<p>Diễn ra tại Đại Vị Diện cao hơn hẳn Thánh Linh Tiên Vực. Không Minh là người sáng lập toàn bộ công pháp, võ kỹ bậc Hoang Phẩm rồi truyền thừa xuống các vị diện nhỏ hơn (~1.500 chương).</p>" +
      '<a href="#/sap-ra-mat/hoang-to" class="glossary-ch-link">Xem hồ sơ Hoang Tổ →</a>' +
      "</article>" +
      '<article class="universe-node">' +
      '<div class="universe-era">Kỷ Nguyên Trước · Thái Cổ</div>' +
      "<h4>Tổ Long (Ngao Thương Khung)</h4>" +
      "<p>Chung vị diện và vũ trụ với Vương Chiêu Quân nhưng thuộc Kỷ Nguyên Thái Cổ trước trận đại kiếp Thánh Linh Đạo Thụ — truyền kỳ về vị Tổ Long thời Vương Chiêu Quân (~1.800 chương).</p>" +
      '<a href="#/sap-ra-mat/to-long" class="glossary-ch-link">Xem hồ sơ Tổ Long →</a>' +
      "</article>" +
      '<article class="universe-node is-current">' +
      '<div class="universe-era">Kỷ Nguyên Hiện Tại · Đang Phát Hành</div>' +
      "<h4>Truyền Kỳ Thánh Linh (Vương Chiêu Quân)</h4>" +
      "<p>Tác phẩm đầu tay mở cánh cửa vũ trụ: từ phàm nhân mang Thánh Linh Đạo Chủng đi xuyên Tháp Vô Cực, chạm dấu tích Hoang Tổ (Ch. 204) và Nghịch Lân Tổ Long (Ch. 223) hướng tới Tiên Đế.</p>" +
      '<a href="#/doc/' +
      resumeCh +
      '" class="glossary-ch-link">Vào đọc ngay (500 chương) →</a>' +
      "</article>" +
      "</section>" +
      '<div class="section-heading"><h2>Kho Tư Liệu &amp; Bách Khoa Tiên Vực</h2><span>Tra cứu hệ thống tu luyện</span></div>' +
      '<section class="vault-grid">' +
      '<a href="#/chu-giai" class="vault-card">' +
      "<h4>Từ Điển Chú Giải (" +
      m.totalGlossary +
      " Mục)</h4>" +
      "<p>Tổng hợp toàn bộ chú giải cảnh giới, đan dược, cổ tự, pháp bảo và thế lực được lồng ghép trong 500 chương truyện.</p>" +
      "</a>" +
      '<a href="#/dai-cuong" class="vault-card">' +
      "<h4>Đại Cương Tổng 2.000 Chương</h4>" +
      "<p>Lộ trình 20 Quyển, Sổ Định Mệnh Bằng Hữu và dàn ý chi tiết Quyển 1–5 kèm lớp che tiết lộ cốt truyện an toàn.</p>" +
      "</a>" +
      '<a href="#/thu-vien/00" class="vault-card">' +
      "<h4>Bách Khoa Thánh Linh (Tập 00–07)</h4>" +
      "<p>Tài liệu gốc về 78 cảnh giới, Thập Tam Thủy Tổ, Bát Đại Gia Tộc, hệ thống Tam Đạo và cơ chế thế giới quan.</p>" +
      "</a>" +
      "</section>";
  }

  /* VIEW 1: Novel Detail Page (#/truyen/truyen-ky-thanh-linh) */
  function renderNovelHome() {
    setActiveNav("novel");
    currentChapterNum = null;
    readProgressEl.style.width = "0%";
    document.title = "Truyền Kỳ Thánh Linh (500 Chương) — Thánh Linh Thư Viện";

    const m = CATALOG.meta;
    const resumeCh = state.lastChapter || 1;
    const hasProgress = state.readChapters.length > 0 || resumeCh > 1;
    const resumeObj = CATALOG.chapters.find((c) => c.num === resumeCh) || CATALOG.chapters[0];

    let tabBody = "";
    if (homeActiveTab === "intro") {
      const volBlocks = CATALOG.volumes
        .map((v) => {
          const arcsHtml = CATALOG.parts
            .filter((p) => p.volume === v.num)
            .map((p) => {
              const firstCh = (p.num - 1) * 10 + 1;
              return (
                '<li><a href="#/doc/' +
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
        CATALOG.prefaceHtml +
        "<h3>Hành Trình Năm Quyển Hiện Có (Chương 1 – 500)</h3>" +
        "<p><strong>Quyển Một (Ch. 1–100):</strong> Từ Đại Sảnh Khởi Nguyên xuống Làng Hoa Thánh, Khu Mỏ Tinh Thạch, Đầm Linh Ngư, Bách Thảo Cốc, Thanh Phong Kiếm Phái, Xưởng Rèn Hỏa Lò, Địa Mạch Hắc Uyên tới Cổng Tháp Vô Cực.</p>" +
        "<p><strong>Quyển Hai (Ch. 101–200):</strong> Chinh phục năm tầng hạ giới Tháp Vô Cực, khắc 4 Cổ Tự Đạo Văn, hợp luyện Ngưng Đan Cửu Vân cùng Tô Tiểu Mạch, tiến cấp Kết Đan Đỉnh Phong, ấp nở Tiểu Thanh và lập Thanh Linh Minh.</p>" +
        "<p><strong>Quyển Ba (Ch. 201–300):</strong> Khám phá Trung Tầng Tháp Vô Cực (bắt gặp bia <em>Hoang Tổ</em> và <em>Nghịch Lân Tổ Long</em>), Chưởng Môn Lâm Thanh Huyền hy sinh mở đường <strong>Phá Đan Kết Anh</strong>, truy kích Dạ Lệ tới cửa Tầng 15.</p>" +
        "<p><strong>Quyển Bốn (Ch. 301–400):</strong> Diệt Dạ Lệ và Hư Không Ma Vương đoạt danh hiệu Vua Hầm Ngục, bùng nổ <em>Đại Cú Lật Ngược Thứ Nhất</em>, lão trưởng làng Âu Dương Lẫm hóa thân vào Cây Hoa Thánh bảo vệ dân làng rồi Chiêu Quân phi thăng <strong>Thượng Giới</strong>.</p>" +
        "<p><strong>Quyển Năm (Ch. 401–500):</strong> Gặp bản tôn Phản Hư Thạch Cửu Trọng tại Thượng Giới, trồng sống Hạt Giống Hoa Thánh trong Tiểu Thế Giới, đấu trí tại Luận Đạo Đài Thượng Giới, tái ngộ Tô Tiểu Mạch Đêm Hoa Đăng, đột phá <strong>Hóa Thần</strong> mở <strong>Lôi Đạo</strong> tiến vào Tứ Đại Thánh Địa.</p>" +
        "</div>" +
        "<div>" +
        volBlocks +
        "</div>" +
        "</div>";
    } else if (homeActiveTab === "chapters") {
      tabBody =
        '<div class="toc-controls">' +
        '<input type="search" class="toc-filter-input" id="home-ch-filter" placeholder="Tìm theo số chương hoặc tiêu đề..." value="' +
        escHtml(homeChapterQuery) +
        '">' +
        '<a href="#/muc-luc" class="btn btn-outline btn-sm">Mở Trang Mục Lục Riêng →</a>' +
        "</div>" +
        renderVolumeAndPartPills(homeVolumeFilter, homePartFilter, "data-vol-filter", "data-part-filter") +
        '<div id="home-chapter-list">' +
        renderPartListMarkup(homeVolumeFilter, homePartFilter, homeChapterQuery) +
        "</div>";
    } else {
      tabBody =
        '<div class="toc-controls">' +
        '<input type="search" class="toc-filter-input" id="home-gl-filter" placeholder="Lọc chú giải (ví dụ: Kim Đan, Tháp Vô Cực, Lôi Đạo...)" value="' +
        escHtml(homeGlossaryQuery) +
        '">' +
        '<a href="#/chu-giai" class="btn btn-outline btn-sm">Mở Từ Điển Chú Giải Riêng →</a>' +
        "</div>" +
        '<div id="home-glossary-list">' +
        renderGlossaryCards(homeGlossaryQuery) +
        "</div>";
    }

    appRoot.innerHTML =
      '<div class="breadcrumb"><a href="#/">Trang Chủ</a> <span>›</span> <span>Tiểu Thuyết Đầu Tay</span> <span>›</span> <span>Truyền Kỳ Thánh Linh</span></div>' +
      '<section class="book-card">' +
      '<div class="book-cover-wrap"><img src="assets/cover.jpg" alt="Bìa sách Truyền Kỳ Thánh Linh" class="book-cover"></div>' +
      "<div>" +
      '<div class="book-eyebrow">Tiểu Thuyết Đầu Tay · Dự Kiến ' +
      m.plannedChapters.toLocaleString("vi-VN") +
      " Chương</div>" +
      '<h1 class="book-title">' +
      escHtml(m.title) +
      "</h1>" +
      '<p class="book-subtitle">' +
      escHtml(m.subtitle) +
      " · Năm Quyển Liên Mạch</p>" +
      '<div class="book-tags">' +
      '<span class="tag-pill">Nhân vật chính: ' +
      escHtml(m.protagonist) +
      "</span>" +
      '<span class="tag-pill">Đạo lữ: ' +
      escHtml(m.heroine) +
      "</span>" +
      '<span class="tag-pill">Đa góc nhìn · Thuần Việt 100%</span>' +
      '<span class="tag-pill">Logic khớp nối &amp; Đấu trí</span>' +
      "</div>" +
      '<div class="book-stats">' +
      '<div class="stat-cell"><strong>' +
      m.totalChapters +
      "</strong><span>Chương đã đăng</span></div>" +
      '<div class="stat-cell"><strong>' +
      m.totalWords.toLocaleString("vi-VN") +
      "</strong><span>Tổng số từ</span></div>" +
      '<div class="stat-cell"><strong>' +
      m.totalGlossary +
      "</strong><span>Hộp Chú Giải</span></div>" +
      '<div class="stat-cell"><strong>' +
      m.totalOuterScenes +
      "</strong><span>Phân cảnh ngoại cảnh</span></div>" +
      "</div>" +
      '<div class="book-actions">' +
      '<a href="#/doc/' +
      resumeCh +
      '" class="btn btn-primary">' +
      (hasProgress ? "Đọc Tiếp Chương " + resumeCh : "Đọc Từ Chương 1") +
      "</a>" +
      '<a href="#/muc-luc" class="btn btn-outline">Mục Lục 500 Chương</a>' +
      '<a href="#/dai-cuong" class="btn btn-outline">Đại Cương 2.000</a>' +
      '<a href="#/thu-vien/00" class="btn btn-outline">Thư Viện 00–07</a>' +
      "</div>" +
      '<p class="read-progress-note">' +
      (hasProgress
        ? "Tiến độ hiện tại: đã đánh dấu đọc <strong>" +
          state.readChapters.length +
          "/" +
          m.totalChapters +
          "</strong> chương · Đang dừng tại <strong>Chương " +
          resumeObj.num +
          ": " +
          escHtml(resumeObj.title) +
          "</strong>."
        : "Bắt đầu hành trình từ Quảng Trường Khởi Nguyên cùng thanh niên áo vải Vương Chiêu Quân.") +
      "</p>" +
      "</div>" +
      "</section>" +
      '<section class="book-tabs-wrap">' +
      '<div class="tabs-bar">' +
      '<button type="button" class="tab-btn ' +
      (homeActiveTab === "intro" ? "active" : "") +
      '" data-home-tab="intro">Giới Thiệu &amp; 5 Quyển</button>' +
      '<button type="button" class="tab-btn ' +
      (homeActiveTab === "chapters" ? "active" : "") +
      '" data-home-tab="chapters">Danh Sách Chương (' +
      m.totalChapters +
      ")</button>" +
      '<button type="button" class="tab-btn ' +
      (homeActiveTab === "glossary" ? "active" : "") +
      '" data-home-tab="glossary">Từ Điển Chú Giải (' +
      m.totalGlossary +
      ")</button>" +
      "</div>" +
      '<div class="tab-panel">' +
      tabBody +
      "</div>" +
      "</section>";

    document.querySelectorAll("[data-home-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        homeActiveTab = btn.dataset.homeTab;
        renderNovelHome();
      });
    });

    document.querySelectorAll("[data-vol-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        homeVolumeFilter = Number(btn.dataset.volFilter);
        homePartFilter = 0;
        renderNovelHome();
      });
    });

    document.querySelectorAll("[data-part-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        homePartFilter = Number(btn.dataset.partFilter);
        renderNovelHome();
      });
    });

    const chFilter = document.getElementById("home-ch-filter");
    if (chFilter) {
      chFilter.addEventListener("input", (e) => {
        homeChapterQuery = e.target.value;
        document.getElementById("home-chapter-list").innerHTML = renderPartListMarkup(
          homeVolumeFilter,
          homePartFilter,
          homeChapterQuery
        );
      });
    }

    const glFilter = document.getElementById("home-gl-filter");
    if (glFilter) {
      glFilter.addEventListener("input", (e) => {
        homeGlossaryQuery = e.target.value;
        document.getElementById("home-glossary-list").innerHTML = renderGlossaryCards(
          homeGlossaryQuery
        );
      });
    }
  }

  /* VIEW: Upcoming Novels Showcase (#/sap-ra-mat & #/sap-ra-mat/<slug>) */
  function renderUpcomingList() {
    setActiveNav("upcoming");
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
      '<p class="muted-text" style="margin:0">Hai siêu phẩm tiền truyện và thượng giới vị diện đang được hoàn thiện song song với bộ đầu tay <strong>Truyền Kỳ Thánh Linh</strong>.</p>' +
      "</div>" +
      '<div class="poster-grid">' +
      cardsHtml +
      "</div>";
  }

  function renderUpcomingDetail(slug) {
    setActiveNav("upcoming");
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

    const crossLink =
      u.slug === "hoang-to"
        ? '<a href="#/doc/204" class="btn btn-outline">Đọc Dấu Tích Hoang Tổ Tại Ch. 204 →</a>'
        : '<a href="#/doc/223" class="btn btn-outline">Đọc Nghịch Lân Tổ Long Tại Ch. 223 →</a>';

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
      crossLink +
      '<a href="#/truyen/truyen-ky-thanh-linh" class="btn btn-primary">Đọc Truyền Kỳ Thánh Linh (500 Ch.)</a>' +
      '<a href="#/" class="btn btn-outline">Về Trang Chủ</a>' +
      "</div>" +
      "</div>" +
      "</section>";
  }

  /* VIEW 2: Chapter Reader (supports 50 parts / 500 chapters) */
  function renderReader(chNum) {
    const ch = CATALOG.chapters.find((c) => c.num === chNum) || CATALOG.chapters[0];
    if (!ch) return renderPortalHome();
    setActiveNav("read");
    currentChapterNum = ch.num;

    state.lastChapter = ch.num;
    if (!state.readChapters.includes(ch.num)) {
      state.readChapters.push(ch.num);
    }
    saveState();
    updateHeaderLinks();

    const partsMap = getPartsLookup();
    const pMeta = partsMap[ch.part] || { num: ch.part, volume: ch.volume, title: "" };
    const isBookmarked = state.bookmarks.some((b) => b.chapter === ch.num);

    document.title = "Chương " + ch.num + ": " + ch.title + " — Truyền Kỳ Thánh Linh";

    const selectOpts = CATALOG.chapters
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

    const prevHref = ch.num > 1 ? "#/doc/" + (ch.num - 1) : null;
    const nextHref = ch.num < CATALOG.chapters.length ? "#/doc/" + (ch.num + 1) : null;

    const epilogueMarkup =
      ch.num === CATALOG.chapters.length
        ? '<section class="epilogue-box"><h3>Lời Hẹn Quyển Sáu</h3>' + CATALOG.epilogueHtml + "</section>"
        : "";

    appRoot.innerHTML =
      '<div class="breadcrumb"><a href="#/">Trang Chủ</a> <span>›</span> <a href="#/truyen/truyen-ky-thanh-linh">Truyền Kỳ Thánh Linh</a> <span>›</span> <a href="#/muc-luc">Quyển ' +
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
        : '<a href="#/dai-cuong" class="btn btn-outline btn-sm">Xem Đại Cương Q.6 →</a>') +
      "</div>" +
      '<header class="chapter-header">' +
      '<div class="chapter-kicker">Quyển ' +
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
        : '<a href="#/truyen/truyen-ky-thanh-linh" class="btn btn-outline">← Trang Truyện</a>') +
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
        : '<a href="#/dai-cuong" class="btn btn-primary">Đón Đọc Quyển Sáu →</a>') +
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
      '" id="rail-lore" title="Bật/tắt hộp Chú Giải Tiên Vực">' +
      '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>' +
      "<span>Chú Giải</span></button>" +
      '<button type="button" class="rail-btn" id="rail-top" title="Lên đầu chương">' +
      '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><polyline points="18 15 12 9 6 15"/></svg>' +
      "<span>Đầu</span></button>" +
      "</aside>" +
      "</div>";

    const selectEl = document.getElementById("reader-ch-select");
    selectEl.addEventListener("change", (e) => {
      window.location.hash = "#/doc/" + e.target.value;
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
    document.getElementById("btn-chapter-bookmark").addEventListener("click", () => toggleBookmark(ch));
    document.getElementById("rail-bookmark").addEventListener("click", () => toggleBookmark(ch));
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
      ttsToggleOrOpenFromReader(ch);
    });
    document.getElementById("rail-tts").addEventListener("click", () => {
      ttsToggleOrOpenFromReader(ch);
    });
    const proseClickContainer = document.getElementById("reader-prose-container");
    if (proseClickContainer) {
      proseClickContainer.addEventListener("click", (e) => {
        if (!ttsState.isOpen || ttsState.chapterNum !== ch.num) return;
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

    const renderTargetNum = ch.num;
    ensurePartLoaded(ch.part)
      .then((partMap) => {
        if (currentChapterNum !== renderTargetNum) return;
        const bodyObj = partMap && partMap[String(ch.num)];
        const proseEl = document.getElementById("reader-prose-container");
        if (!proseEl) return;
        proseEl.innerHTML = bodyObj ? bodyObj.html : "<p>Không tìm thấy nội dung chương.</p>";

        const savedY = state.scrollMap[ch.num];
        const autoPlayingThis =
          ttsState.pendingAutoPlay && ttsState.pendingAutoPlay.chapter === ch.num;
        if (!autoPlayingThis && savedY && savedY > 120) {
          setTimeout(() => window.scrollTo(0, savedY), 30);
        } else if (!autoPlayingThis) {
          window.scrollTo(0, 0);
        }

        onReaderProseReady(ch);

        if (ch.part < CATALOG.parts.length && (ch.num % 10 === 0 || ch.num % 10 >= 8)) {
          ensurePartLoaded(ch.part + 1).catch(() => {});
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

  /* VIEW 3: Full Chapter Index (500 chapters) */
  function renderFullToc() {
    setActiveNav("novel");
    currentChapterNum = null;
    readProgressEl.style.width = "0%";
    document.title = "Mục Lục " + CATALOG.meta.totalChapters + " Chương — Truyền Kỳ Thánh Linh";

    let filterVal = "";
    let vFilter = 0;
    let pFilter = 0;

    function draw() {
      appRoot.innerHTML =
        '<div class="breadcrumb"><a href="#/">Trang Chủ</a> <span>›</span> <a href="#/truyen/truyen-ky-thanh-linh">Truyền Kỳ Thánh Linh</a> <span>›</span> <span>Mục Lục ' +
        CATALOG.meta.totalChapters +
        " Chương</span></div>" +
        '<section class="doc-paper">' +
        '<div class="toc-controls">' +
        "<div>" +
        '<h1 style="margin:0;font-family:Lora,serif;font-size:25px">Mục Lục Toàn Bộ (Chương 1 – ' +
        CATALOG.meta.totalChapters +
        ")</h1>" +
        '<p class="muted-text">Đã đọc <strong>' +
        state.readChapters.length +
        "/" +
        CATALOG.meta.totalChapters +
        "</strong> chương · Tổng " +
        CATALOG.meta.totalWords.toLocaleString("vi-VN") +
        " từ</p>" +
        "</div>" +
        '<input type="search" class="toc-filter-input" id="full-toc-filter" placeholder="Tìm tên chương hoặc số chương..." value="' +
        escHtml(filterVal) +
        '">' +
        "</div>" +
        renderVolumeAndPartPills(vFilter, pFilter, "data-toc-vol", "data-toc-part") +
        '<div id="full-toc-body">' +
        renderPartListMarkup(vFilter, pFilter, filterVal) +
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
          vFilter,
          pFilter,
          filterVal
        );
      });
    }
    draw();
  }

  /* VIEW 4: Glossary Dictionary */
  function renderGlossaryPage() {
    setActiveNav("");
    currentChapterNum = null;
    readProgressEl.style.width = "0%";
    document.title = "Từ Điển " + CATALOG.glossary.length + " Chú Giải Tiên Vực — Thánh Linh Thư Viện";

    let q = "";
    appRoot.innerHTML =
      '<div class="breadcrumb"><a href="#/">Trang Chủ</a> <span>›</span> <span>Từ Điển Chú Giải (' +
      CATALOG.glossary.length +
      ")</span></div>" +
      '<section class="doc-paper">' +
      '<div class="toc-controls">' +
      "<div>" +
      '<h1 style="margin:0;font-family:Lora,serif;font-size:25px">Từ Điển Chú Giải Tiên Vực (' +
      CATALOG.glossary.length +
      " Mục)</h1>" +
      '<p class="muted-text">Tổng hợp toàn bộ chú giải từ Chương 1 đến Chương ' +
      CATALOG.meta.totalChapters +
      "</p>" +
      "</div>" +
      '<input type="search" class="toc-filter-input" id="gl-page-filter" placeholder="Lọc chú giải (có dấu hoặc không dấu)...">' +
      "</div>" +
      '<div id="gl-page-body">' +
      renderGlossaryCards(q) +
      "</div>" +
      "</section>";

    document.getElementById("gl-page-filter").addEventListener("input", (e) => {
      q = e.target.value;
      document.getElementById("gl-page-body").innerHTML = renderGlossaryCards(q);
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

  /* VIEW 5: 2000-Chapter Outline */
  function renderOutlinePage() {
    setActiveNav("lore");
    currentChapterNum = null;
    readProgressEl.style.width = "0%";
    document.title = "Đại Cương Tổng 2.000 Chương — Thánh Linh Thư Viện";
    appRoot.innerHTML = '<div class="reader-paper"><div class="reader-loading">Đang mở Đại Cương 2.000 Chương...</div></div>';

    ensureLoreLoaded()
      .then((lore) => {
        if (currentChapterNum !== null) return;
        const outline = lore.outline;
        const tocHtml = outline.toc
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
          '<div class="breadcrumb"><a href="#/">Trang Chủ</a> <span>›</span> <span>Đại Cương Tổng 2.000 Chương</span></div>' +
          '<div class="spoiler-banner">' +
          "<span><strong>Lưu ý tiết lộ cốt truyện:</strong> Phần <em>Sổ Định Mệnh Bằng Hữu</em>, <em>Lộ Trình Cú Lật Ngược</em> và <em>Dàn Ý Chi Tiết</em> chứa tình tiết tương lai.</span>" +
          '<button type="button" class="btn btn-outline btn-sm" id="btn-toggle-spoilers">' +
          (state.settings.hideOutlineSpoilers ? "Đang Ẩn Tiết Lộ — Bấm Để Hiện" : "Đang Hiện Đầy Đủ — Bấm Để Ẩn Tiết Lộ") +
          "</button>" +
          "</div>" +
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

        if (state.settings.hideOutlineSpoilers) {
          maskOutlineSpoilers();
        }

        document.getElementById("btn-toggle-spoilers").addEventListener("click", () => {
          state.settings.hideOutlineSpoilers = !state.settings.hideOutlineSpoilers;
          saveState();
          renderOutlinePage();
        });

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

  /* Global Search */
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
        CATALOG.meta.totalChapters +
        " chương, toàn bộ Chú Giải Tiên Vực, 2 dự án mới, Đại Cương và Thư Viện 00–07.</div>";
      return;
    }

    if ((searchScope === "all" || searchScope === "lore") && !window.TTTL_LORE) {
      ensureLoreLoaded()
        .then(() => {
          if (globalSearchInput.value.trim() === q) runGlobalSearch(q);
        })
        .catch(() => {});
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
      for (let i = 0; i < CATALOG.chapters.length; i++) {
        const ch = CATALOG.chapters[i];
        const partObj = window.TTTL_PARTS[ch.part];
        const plain = partObj && partObj[String(ch.num)] ? partObj[String(ch.num)].plain : "";
        const titleHit = normalizeVi("Chuong " + ch.num + " " + ch.title).includes(normQ);
        const bodyHit = plain && normalizeVi(plain).includes(normQ);
        if (titleHit || bodyHit) {
          chHits.push({ ch, plain });
          if (chHits.length >= 20) break;
        }
      }
      if (chHits.length) {
        totalHits += chHits.length;
        const loadedCount = Object.keys(window.TTTL_PARTS).length;
        html +=
          '<div class="search-group-title">Truyền Kỳ Thánh Linh (500 Chương · Đã nạp toàn văn ' +
          loadedCount +
          "/50 phần)</div>";
        html += chHits
          .map(({ ch, plain }) => {
            const snippet = plain
              ? highlightSnippet(plain, q)
              : "Quyển " + ch.volume + " · Phần " + ch.part + " (" + ch.words.toLocaleString("vi-VN") + " từ)";
            return (
              '<a href="#/doc/' +
              ch.num +
              '" class="search-hit" data-search-link>' +
              "<strong>Chương " +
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
      const glHits = CATALOG.glossary
        .filter((g) => normalizeVi(g.title + " " + g.bodyText).includes(normQ))
        .slice(0, 12);
      if (glHits.length) {
        totalHits += glHits.length;
        html += '<div class="search-group-title">Từ Điển Chú Giải Tiên Vực</div>';
        html += glHits
          .map(
            (g) =>
              '<a href="#/doc/' +
              g.chapterNum +
              '" class="search-hit" data-search-link>' +
              "<strong>" +
              escHtml(g.title) +
              " (Chương " +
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
      if (normalizeVi(window.TTTL_LORE.outline.plain).includes(normQ)) {
        loreHits.push({
          href: "#/dai-cuong",
          title: window.TTTL_LORE.outline.title,
          snippet: highlightSnippet(window.TTTL_LORE.outline.plain, q)
        });
      }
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
        : '<div class="search-empty">Chưa thấy kết quả trong phần đã nạp. Hãy bấm <strong>Nạp toàn văn 50 phần</strong> ở trên nếu muốn dò từng câu thoại trong đủ 500 chương.</div>';
  }

  /* Router */
  function handleRoute() {
    closeAllOverlays();
    if (mobileNavEl) mobileNavEl.hidden = true;
    const rawHash = window.location.hash || "#/";
    const hash = rawHash.replace(/^#/, "");
    const docMatch = hash.match(/^\/doc\/(\d+)/);

    if (docMatch) {
      const nextChNum = Number(docMatch[1]);
      if (ttsState.isOpen && ttsState.chapterNum !== nextChNum) {
        cancelSpeechOnly();
        ttsState.isPlaying = false;
        ttsState.isPaused = false;
        ttsState.blocks = [];
        ttsState.chunks = [];
        ttsState.chunkIdx = 0;
        if (!ttsState.pendingAutoPlay || ttsState.pendingAutoPlay.chapter !== nextChNum) {
          ttsState.pendingAutoPlay = null;
        }
      }
      renderReader(nextChNum);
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
    if (hash.startsWith("/truyen/")) {
      renderNovelHome();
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
    if (hash.startsWith("/muc-luc")) {
      renderFullToc();
      window.scrollTo(0, 0);
      return;
    }
    if (hash.startsWith("/chu-giai")) {
      renderGlossaryPage();
      window.scrollTo(0, 0);
      return;
    }
    if (hash.startsWith("/dai-cuong")) {
      renderOutlinePage();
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
      if (currentChapterNum === null) {
        readProgressEl.style.width = "0%";
        return;
      }
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const pct = docHeight > 0 ? Math.min(100, Math.max(0, (window.scrollY / docHeight) * 100)) : 0;
      readProgressEl.style.width = pct.toFixed(1) + "%";
      state.scrollMap[currentChapterNum] = Math.round(window.scrollY);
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
      const chNum = Number(delBtn.dataset.delBm);
      state.bookmarks = state.bookmarks.filter((b) => b.chapter !== chNum);
      saveState();
      updateHeaderLinks();
      renderBookmarksDrawer();
      if (currentChapterNum === chNum) {
        const bmBtn = document.getElementById("btn-chapter-bookmark");
        const railBm = document.getElementById("rail-bookmark");
        if (bmBtn) {
          bmBtn.textContent = "Đánh Dấu";
          bmBtn.classList.remove("active");
        }
        if (railBm) railBm.classList.remove("active");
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
      document.querySelectorAll("#search-scopes .scope-chip[data-scope]").forEach((c) => c.classList.toggle("active", c === btn));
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
          deepLoadBtn.textContent = "Đã nạp đủ 50 phần ✓";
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
    } else if (currentChapterNum !== null) {
      const k = e.key.toLowerCase();
      if (k === "v") {
        e.preventDefault();
        const ch = CATALOG.chapters.find((c) => c.num === currentChapterNum);
        if (ch) ttsToggleOrOpenFromReader(ch);
      } else if (e.key === " " && ttsState.isOpen) {
        const isInteractive = tag === "BUTTON" || tag === "A";
        if (!isInteractive) {
          e.preventDefault();
          ttsTogglePlayPause();
        }
      } else if (e.key === "ArrowLeft" && currentChapterNum > 1) {
        window.location.hash = "#/doc/" + (currentChapterNum - 1);
      } else if (e.key === "ArrowRight" && currentChapterNum < CATALOG.chapters.length) {
        window.location.hash = "#/doc/" + (currentChapterNum + 1);
      }
    }
  });

  /* === CHẾ ĐỘ ĐỌC BẰNG GIỌNG NÓI (WEB SPEECH API) === */
  const TTS_SUPPORTED =
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof SpeechSynthesisUtterance !== "undefined";
  const TTS_RATES = [0.8, 0.9, 1.0, 1.15, 1.25, 1.5, 1.75, 2.0];

  const ttsState = {
    isOpen: false,
    isPlaying: false,
    isPaused: false,
    chapterNum: null,
    chapterTitle: "",
    blocks: [],
    blockIdx: 0,
    chunkIdx: 0,
    chunks: [],
    sessionId: 0,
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
  const ttsVoiceHintEl = document.getElementById("tts-voice-hint");
  const ttsRateRangeEl = document.getElementById("tts-rate-range");
  const ttsRateValEl = document.getElementById("tts-rate-val");
  const ttsPitchRangeEl = document.getElementById("tts-pitch-range");
  const ttsPitchValEl = document.getElementById("tts-pitch-val");
  const ttsUnsupportedEl = document.getElementById("tts-unsupported-note");

  function cleanForSpeech(raw) {
    return String(raw || "")
      .replace(/【|】/g, " ")
      .replace(/\*\*\*/g, " ")
      .replace(/[·→←★]+/g, ", ")
      .replace(/\s*[—–]\s*/g, ", ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function splitIntoSpeechChunks(text, maxLen) {
    const limit = maxLen || 190;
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

  function isVietnameseVoice(v) {
    const lang = String((v && v.lang) || "");
    const name = String((v && v.name) || "");
    return /^vi([-_]|$)/i.test(lang) || /vietnam|việt|hoaimy|namminh/i.test(name);
  }

  function scoreVoice(v) {
    let score = 0;
    const name = String((v && v.name) || "");
    if (isVietnameseVoice(v)) score += 1000;
    if (/natural|online|enhanced|neural/i.test(name)) score += 120;
    if (/google/i.test(name)) score += 80;
    if (/hoaimy|namminh|linh|\ban\b/i.test(name)) score += 50;
    if (v && v.localService) score += 10;
    return score;
  }

  function refreshVoices() {
    if (!TTS_SUPPORTED || !window.speechSynthesis.getVoices) return;
    const raw = window.speechSynthesis.getVoices() || [];
    const sorted = raw.slice().sort((a, b) => scoreVoice(b) - scoreVoice(a));
    ttsState.voices = sorted;

    if (!ttsVoiceSelectEl) return;
    const viVoices = sorted.filter(isVietnameseVoice);
    const otherVoices = sorted.filter((v) => !isVietnameseVoice(v));

    if (!state.settings.ttsVoiceURI || !sorted.some((v) => v.voiceURI === state.settings.ttsVoiceURI)) {
      if (viVoices.length > 0) {
        state.settings.ttsVoiceURI = viVoices[0].voiceURI;
      } else if (sorted.length > 0) {
        state.settings.ttsVoiceURI = sorted[0].voiceURI;
      }
    }

    let optHtml = "";
    if (viVoices.length > 0) {
      optHtml += '<optgroup label="Giọng Tiếng Việt">';
      viVoices.forEach((v) => {
        const sel = v.voiceURI === state.settings.ttsVoiceURI ? " selected" : "";
        optHtml +=
          '<option value="' +
          escHtml(v.voiceURI) +
          '"' +
          sel +
          ">" +
          escHtml(v.name) +
          " (" +
          escHtml(v.lang) +
          ")</option>";
      });
      optHtml += "</optgroup>";
    }
    if (otherVoices.length > 0) {
      optHtml += '<optgroup label="Giọng khác trên thiết bị">';
      otherVoices.slice(0, 25).forEach((v) => {
        const sel = v.voiceURI === state.settings.ttsVoiceURI ? " selected" : "";
        optHtml +=
          '<option value="' +
          escHtml(v.voiceURI) +
          '"' +
          sel +
          ">" +
          escHtml(v.name) +
          " (" +
          escHtml(v.lang) +
          ")</option>";
      });
      optHtml += "</optgroup>";
    }
    if (!optHtml) {
      optHtml = '<option value="">Mặc định trình duyệt (Tiếng Việt)</option>';
    }
    ttsVoiceSelectEl.innerHTML = optHtml;

    if (ttsVoiceHintEl) {
      if (viVoices.length === 0) {
        ttsVoiceHintEl.hidden = false;
        ttsVoiceHintEl.textContent =
          raw.length === 0
            ? "Đang tải danh sách giọng đọc từ thiết bị (hệ thống vẫn mặc định ngôn ngữ vi-VN)."
            : "Thiết bị chưa cài gói giọng Tiếng Việt (Windows Speech / Google TTS / Siri Tiếng Việt); hệ thống sẽ dùng giọng mặc định với nhãn vi-VN.";
      } else {
        ttsVoiceHintEl.hidden = true;
      }
    }
    syncTtsUi();
  }

  function getSelectedVoice() {
    if (!ttsState.voices.length) return null;
    const found = ttsState.voices.find((v) => v.voiceURI === state.settings.ttsVoiceURI);
    if (found) return found;
    return ttsState.voices.find(isVietnameseVoice) || ttsState.voices[0] || null;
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

  function cancelSpeechOnly() {
    ttsState.sessionId += 1;
    if (TTS_SUPPORTED) {
      try {
        window.speechSynthesis.cancel();
      } catch (e) {
        // Ignore synthesis cancel errors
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
      // Ignore unsupported wakeLock errors
    }
  }

  function releaseWakeLock() {
    const sentinel = ttsState.wakeLock;
    ttsState.wakeLock = null;
    if (sentinel && typeof sentinel.release === "function") {
      try {
        sentinel.release().catch(() => {});
      } catch (e) {
        // Ignore release errors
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
      ttsStatusTitleEl.textContent = ttsState.chapterNum
        ? "Chương " + ttsState.chapterNum + ": " + ttsState.chapterTitle
        : "Chế Độ Nghe Truyện";
    }
    if (ttsStatusSubEl) {
      if (ttsState.statusNote) {
        ttsStatusSubEl.textContent = ttsState.statusNote;
      } else {
        const v = getSelectedVoice();
        const vName = v ? v.name : "Mặc định Tiếng Việt";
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

  function speakCurrentChunk() {
    if (!TTS_SUPPORTED) {
      ttsState.isPlaying = false;
      ttsState.statusNote = "Trình duyệt chưa hỗ trợ Web Speech API";
      syncTtsUi();
      return;
    }
    if (currentChapterNum !== ttsState.chapterNum || !ttsState.blocks.length) {
      ttsState.isPlaying = false;
      syncTtsUi();
      return;
    }
    if (ttsState.blockIdx >= ttsState.blocks.length) {
      finishChapterSpeech();
      return;
    }

    const block = ttsState.blocks[ttsState.blockIdx];
    if (!ttsState.chunks.length || ttsState.chunkIdx === 0) {
      ttsState.chunks = splitIntoSpeechChunks(block.text, 190);
    }
    if (!ttsState.chunks.length) {
      ttsState.blockIdx += 1;
      ttsState.chunkIdx = 0;
      speakCurrentChunk();
      return;
    }

    const chunkText = ttsState.chunks[ttsState.chunkIdx];
    ttsState.statusNote = "";
    highlightSpeakingBlock(ttsState.blockIdx);

    state.ttsMap[ttsState.chapterNum] = ttsState.blockIdx;
    saveState();

    const utt = new SpeechSynthesisUtterance(chunkText);
    const selectedVoice = getSelectedVoice();
    utt.lang = selectedVoice && selectedVoice.lang ? selectedVoice.lang : "vi-VN";
    if (selectedVoice) utt.voice = selectedVoice;
    utt.rate = state.settings.ttsRate;
    utt.pitch = state.settings.ttsPitch;

    const sid = ttsState.sessionId;
    utt.onend = function () {
      if (sid !== ttsState.sessionId || !ttsState.isPlaying) return;
      ttsState.chunkIdx += 1;
      if (ttsState.chunkIdx < ttsState.chunks.length) {
        speakCurrentChunk();
      } else {
        ttsState.blockIdx += 1;
        ttsState.chunkIdx = 0;
        ttsState.chunks = [];
        if (ttsState.blockIdx < ttsState.blocks.length) {
          speakCurrentChunk();
        } else {
          finishChapterSpeech();
        }
      }
    };
    utt.onerror = function (ev) {
      if (sid !== ttsState.sessionId) return;
      const errCode = ev && ev.error ? String(ev.error) : "";
      if (errCode === "interrupted" || errCode === "canceled") return;
      ttsState.isPlaying = false;
      ttsState.isPaused = true;
      ttsState.chunkIdx = 0;
      releaseWakeLock();
      ttsState.statusNote = "Không thể phát giọng đọc trên thiết bị này";
      syncTtsUi();
    };

    syncTtsUi();
    try {
      window.speechSynthesis.speak(utt);
    } catch (e) {
      ttsState.isPlaying = false;
      releaseWakeLock();
      ttsState.statusNote = "Trình duyệt chặn phát giọng nói";
      syncTtsUi();
    }
  }

  function finishChapterSpeech() {
    const chNum = ttsState.chapterNum;
    const sid = ttsState.sessionId;
    ttsState.isPlaying = false;
    ttsState.isPaused = false;
    ttsState.chunkIdx = 0;
    ttsState.chunks = [];
    clearSpeechHighlight();
    if (state.ttsMap[chNum] !== undefined) {
      delete state.ttsMap[chNum];
      saveState();
    }

    if (ttsState.sleepMode === "chapter") {
      setSleepMode("0");
      releaseWakeLock();
      ttsState.statusNote = "Đã dừng theo hẹn giờ hết chương";
      syncTtsUi();
      return;
    }

    if (state.settings.ttsAutoNext && chNum < CATALOG.chapters.length) {
      const nextNum = chNum + 1;
      ttsState.pendingAutoPlay = { chapter: nextNum, blockIdx: 0 };
      ttsState.statusNote = "Chuẩn bị chuyển sang Chương " + nextNum + "...";
      syncTtsUi();
      setTimeout(() => {
        if (sid !== ttsState.sessionId || !ttsState.isOpen) return;
        if (currentChapterNum === chNum) {
          window.location.hash = "#/doc/" + nextNum;
        }
      }, 900);
      return;
    }

    releaseWakeLock();
    ttsState.statusNote = "Đã đọc xong Chương " + chNum;
    syncTtsUi();
  }

  function ttsStartPlayback() {
    if (!ttsState.blocks.length || currentChapterNum !== ttsState.chapterNum) return;
    if (!TTS_SUPPORTED) {
      ttsState.isOpen = true;
      ttsState.isPlaying = false;
      syncTtsUi();
      return;
    }
    cancelSpeechOnly();
    if (ttsState.blockIdx >= ttsState.blocks.length || ttsState.blockIdx < 0) {
      ttsState.blockIdx = 0;
    }
    ttsState.chunkIdx = 0;
    ttsState.chunks = [];
    ttsState.isOpen = true;
    ttsState.isPlaying = true;
    ttsState.isPaused = false;
    ttsState.statusNote = "";
    acquireWakeLock();
    speakCurrentChunk();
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
    ttsState.statusNote = "";
    highlightSpeakingBlock(clamped);
    state.ttsMap[ttsState.chapterNum] = clamped;
    saveState();
    if (shouldPlay) {
      ttsStartPlayback();
    } else {
      ttsState.isPlaying = false;
      ttsState.isPaused = true;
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

  function ttsToggleOrOpenFromReader(ch) {
    if (ttsState.isOpen && ttsState.chapterNum === ch.num) {
      ttsTogglePlayPause();
      return;
    }
    const proseEl = document.getElementById("reader-prose-container");
    const stillLoading = Boolean(proseEl && proseEl.querySelector(".reader-loading"));
    ttsState.isOpen = true;
    ttsState.chapterNum = ch.num;
    ttsState.chapterTitle = ch.title;
    refreshVoices();
    if (stillLoading) {
      const savedIdx = Number(state.ttsMap[ch.num]);
      ttsState.pendingAutoPlay = {
        chapter: ch.num,
        blockIdx: savedIdx > 0 ? savedIdx : 0
      };
      ttsState.statusNote = "Đang nạp nội dung chương để đọc...";
      syncTtsUi();
      return;
    }
    if (!ttsState.blocks.length) {
      ttsState.blocks = collectChapterBlocks(ch);
      const savedIdx = Number(state.ttsMap[ch.num]);
      ttsState.blockIdx = savedIdx > 0 && savedIdx < ttsState.blocks.length ? savedIdx : 0;
    }
    ttsStartPlayback();
  }

  function onReaderProseReady(ch) {
    if (currentChapterNum !== ch.num) return;
    ttsState.chapterNum = ch.num;
    ttsState.chapterTitle = ch.title;
    ttsState.blocks = collectChapterBlocks(ch);
    ttsState.chunkIdx = 0;
    ttsState.chunks = [];
    ttsState.statusNote = "";

    const autoReq = ttsState.pendingAutoPlay;
    if (autoReq && autoReq.chapter === ch.num) {
      ttsState.pendingAutoPlay = null;
      ttsState.isOpen = true;
      ttsState.blockIdx = Math.max(0, Math.min(ttsState.blocks.length - 1, Number(autoReq.blockIdx) || 0));
      refreshVoices();
      ttsStartPlayback();
      return;
    }

    if (ttsState.isOpen) {
      const savedIdx = Number(state.ttsMap[ch.num]);
      ttsState.blockIdx = savedIdx > 0 && savedIdx < ttsState.blocks.length ? savedIdx : 0;
      ttsState.isPlaying = false;
      ttsState.isPaused = ttsState.blockIdx > 0;
      highlightSpeakingBlock(ttsState.blockIdx);
      syncTtsUi();
    } else {
      syncTtsUi();
    }
  }

  if (ttsBtnPlayEl) {
    ttsBtnPlayEl.addEventListener("click", ttsTogglePlayPause);
  }
  if (ttsBtnPrevEl) {
    ttsBtnPrevEl.addEventListener("click", () => {
      ttsJumpToBlock(ttsState.blockIdx - 1, ttsState.isPlaying);
    });
  }
  if (ttsBtnNextEl) {
    ttsBtnNextEl.addEventListener("click", () => {
      ttsJumpToBlock(ttsState.blockIdx + 1, ttsState.isPlaying);
    });
  }
  if (ttsBtnCloseEl) {
    ttsBtnCloseEl.addEventListener("click", ttsCloseBar);
  }
  if (ttsBtnExpandEl && ttsOptionsPanelEl) {
    ttsBtnExpandEl.addEventListener("click", () => {
      const nextHidden = !ttsOptionsPanelEl.hidden;
      ttsOptionsPanelEl.hidden = nextHidden;
      ttsBtnExpandEl.classList.toggle("active", !nextHidden);
      ttsBtnExpandEl.setAttribute("aria-expanded", nextHidden ? "false" : "true");
      syncTtsUi();
    });
  }
  if (ttsBtnRateEl) {
    ttsBtnRateEl.addEventListener("click", () => {
      const cur = state.settings.ttsRate;
      let nextIdx = TTS_RATES.findIndex((r) => r > cur + 0.01);
      if (nextIdx === -1) nextIdx = 0;
      state.settings.ttsRate = TTS_RATES[nextIdx];
      saveState();
      syncTtsUi();
      if (ttsState.isPlaying) ttsStartPlayback();
    });
  }
  if (ttsVoiceSelectEl) {
    ttsVoiceSelectEl.addEventListener("change", (e) => {
      state.settings.ttsVoiceURI = e.target.value;
      saveState();
      syncTtsUi();
      if (ttsState.isPlaying) ttsStartPlayback();
    });
  }
  if (ttsRateRangeEl) {
    ttsRateRangeEl.addEventListener("input", (e) => {
      state.settings.ttsRate = Number(e.target.value) || 1.0;
      saveState();
      syncTtsUi();
    });
    ttsRateRangeEl.addEventListener("change", () => {
      if (ttsState.isPlaying) ttsStartPlayback();
    });
  }
  if (ttsPitchRangeEl) {
    ttsPitchRangeEl.addEventListener("input", (e) => {
      state.settings.ttsPitch = Number(e.target.value) || 1.0;
      saveState();
      syncTtsUi();
    });
    ttsPitchRangeEl.addEventListener("change", () => {
      if (ttsState.isPlaying) ttsStartPlayback();
    });
  }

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
      if (currentChapterNum !== null) {
        const ch = CATALOG.chapters.find((c) => c.num === currentChapterNum);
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
          if (wasPlaying) ttsStartPlayback();
          else highlightSpeakingBlock(ttsState.blockIdx);
        }
      }
      syncTtsUi();
    });
  });
  document.querySelectorAll("#tts-sleep-choices button").forEach((btn) => {
    btn.addEventListener("click", () => {
      setSleepMode(btn.dataset.ttsSleep);
    });
  });

  if (TTS_SUPPORTED) {
    refreshVoices();
    if (typeof window.speechSynthesis.addEventListener === "function") {
      window.speechSynthesis.addEventListener("voiceschanged", refreshVoices);
    } else {
      window.speechSynthesis.onvoiceschanged = refreshVoices;
    }
    setTimeout(refreshVoices, 400);
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && ttsState.isPlaying) {
      acquireWakeLock();
    }
  });
  window.addEventListener("beforeunload", cancelSpeechOnly);
  window.addEventListener("pagehide", cancelSpeechOnly);

  applySettings();
  updateHeaderLinks();
  handleRoute();
})();
