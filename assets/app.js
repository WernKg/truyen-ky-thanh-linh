(function () {
  "use strict";

  const CATALOG = window.TTTL_CATALOG;
  window.TTTL_PARTS = window.TTTL_PARTS || {};
  const STORAGE_KEY = "tttl_reader_state_v1";

  const DEFAULT_SETTINGS = {
    theme: "paper",
    font: "lora",
    fontSize: 19,
    lineHeight: 1.85,
    width: 760,
    align: "left",
    showLore: true,
    hideOutlineSpoilers: true
  };

  let state = loadState();
  let currentChapterNum = null;
  let searchScope = "all";
  let homeActiveTab = "intro";
  let homeVolumeFilter = 0; // 0 = tat ca, 1 = Q1, 2 = Q2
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
      settings: Object.assign({}, DEFAULT_SETTINGS)
    };
  }

  function saveState() {
    try {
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
      pendingParts[partNum] = loadScriptOnce("data/parts/part-" + pad + ".js").then(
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
      pendingLore = loadScriptOnce("data/lore-data.js").then(() => window.TTTL_LORE);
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
        const pMeta = partsMap[pNum] || { num: pNum, volume: pNum <= 10 ? 1 : 2, title: "", note: "" };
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
            '">Phần ' +
            String(p.num).padStart(2, "0") +
            "</button>"
        )
        .join("") +
      "</div>";

    return volPills + partPills;
  }

  /* VIEW 1: Home / Book Overview */
  function renderHome() {
    setActiveNav("home");
    currentChapterNum = null;
    readProgressEl.style.width = "0%";
    document.title = "Truyền Kỳ Thánh Linh — Thánh Linh Thư Viện";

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
        "<h3>Hành Trình Hai Quyển Hiện Có (Chương 1 – 200)</h3>" +
        "<p><strong>Quyển Một (Chương 1 – 100):</strong> Theo chân chàng thanh niên áo vải <strong>Vương Chiêu Quân</strong> rời Đại Sảnh Khởi Nguyên xuống Làng Hoa Thánh, vượt qua Khu Mỏ Tinh Thạch, Đầm Linh Ngư, Bách Thảo Cốc, Thanh Phong Kiếm Phái, tôi rèn dưới Hỏa Mạch Cốc tới cuộc chiến sinh tử tại Địa Mạch Hắc Uyên trước khi mở ra cánh cửa Tháp Vô Cực.</p>" +
        "<p><strong>Quyển Hai (Chương 101 – 200):</strong> Chinh phục năm tầng hạ giới của Tháp Vô Cực, khắc bốn Cổ Tự Đạo Văn, hợp luyện Ngưng Đan Cửu Vân cùng <strong>Tô Tiểu Mạch</strong>, phá Tiểu Tâm Ma Khảo bước vào <strong>Kết Đan Đỉnh Phong</strong>, ấp nở ấu long <strong>Tiểu Thanh</strong> và sáng lập <strong>Thanh Linh Minh</strong> trước ngưỡng cửa Trung Tầng.</p>" +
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
        '<input type="search" class="toc-filter-input" id="home-gl-filter" placeholder="Lọc chú giải (ví dụ: Kim Đan, Tháp Vô Cực, Đan Độc...)" value="' +
        escHtml(homeGlossaryQuery) +
        '">' +
        '<a href="#/chu-giai" class="btn btn-outline btn-sm">Mở Từ Điển Chú Giải Riêng →</a>' +
        "</div>" +
        '<div id="home-glossary-list">' +
        renderGlossaryCards(homeGlossaryQuery) +
        "</div>";
    }

    appRoot.innerHTML =
      '<div class="breadcrumb"><a href="#/">Thư Viện</a> <span>›</span> <span>Tiên Hiệp Cổ Điển</span> <span>›</span> <span>Truyền Kỳ Thánh Linh</span></div>' +
      '<section class="book-card">' +
      '<div class="book-cover-wrap"><img src="assets/cover.jpg" alt="Bìa sách Truyền Kỳ Thánh Linh" class="book-cover"></div>' +
      "<div>" +
      '<div class="book-eyebrow">Trường Thiên Tiên Hiệp · Dự Kiến ' +
      m.plannedChapters.toLocaleString("vi-VN") +
      " Chương</div>" +
      '<h1 class="book-title">' +
      escHtml(m.title) +
      "</h1>" +
      '<p class="book-subtitle">' +
      escHtml(m.subtitle) +
      " · Hai Quyển Liên Mạch</p>" +
      '<div class="book-tags">' +
      '<span class="tag-pill">Nhân vật chính: ' +
      escHtml(m.protagonist) +
      "</span>" +
      '<span class="tag-pill">Đạo lữ: ' +
      escHtml(m.heroine) +
      "</span>" +
      '<span class="tag-pill">Đa góc nhìn · Thuần Việt 100%</span>' +
      '<span class="tag-pill">Tối ưu đọc di động 24/24</span>' +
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
      '<a href="#/muc-luc" class="btn btn-outline">Mục Lục 200 Chương</a>' +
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
      '" data-home-tab="intro">Giới Thiệu &amp; Lời Tựa</button>' +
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
        renderHome();
      });
    });

    document.querySelectorAll("[data-vol-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        homeVolumeFilter = Number(btn.dataset.volFilter);
        homePartFilter = 0;
        renderHome();
      });
    });

    document.querySelectorAll("[data-part-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        homePartFilter = Number(btn.dataset.partFilter);
        renderHome();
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

  /* VIEW 2: Chapter Reader (with dynamic part script loading + prefetch) */
  function renderReader(chNum) {
    const ch = CATALOG.chapters.find((c) => c.num === chNum) || CATALOG.chapters[0];
    if (!ch) return renderHome();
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
        ? '<section class="epilogue-box"><h3>Lời Hẹn Quyển Ba</h3>' + CATALOG.epilogueHtml + "</section>"
        : "";

    appRoot.innerHTML =
      '<div class="breadcrumb"><a href="#/">Trang Truyện</a> <span>›</span> <a href="#/muc-luc">Quyển ' +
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
        : '<a href="#/dai-cuong" class="btn btn-outline btn-sm">Xem Đại Cương Q.3 →</a>') +
      "</div>" +
      '<header class="chapter-header">' +
      '<div class="chapter-kicker">Quyển ' +
      (ch.volume === 1 ? "Một" : "Hai") +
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
      "</header>" +
      '<div class="reader-prose" id="reader-prose-container"><div class="reader-loading">Đang mở cuộn sách Chương ' +
      ch.num +
      "...</div></div>" +
      epilogueMarkup +
      '<nav class="reader-bottom-nav" aria-label="Chuyển chương">' +
      (prevHref
        ? '<a href="' + prevHref + '" class="btn btn-outline">← Chương Trước</a>'
        : '<a href="#/" class="btn btn-outline">← Trang Truyện</a>') +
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
        : '<a href="#/dai-cuong" class="btn btn-primary">Đón Đọc Quyển Ba →</a>') +
      "</nav>" +
      "</article>" +
      '<aside class="reader-rail" aria-label="Công cụ đọc">' +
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

    const renderTargetNum = ch.num;
    ensurePartLoaded(ch.part)
      .then((partMap) => {
        if (currentChapterNum !== renderTargetNum) return;
        const bodyObj = partMap && partMap[String(ch.num)];
        const proseEl = document.getElementById("reader-prose-container");
        if (!proseEl) return;
        proseEl.innerHTML = bodyObj ? bodyObj.html : "<p>Không tìm thấy nội dung chương.</p>";

        const savedY = state.scrollMap[ch.num];
        if (savedY && savedY > 120) {
          setTimeout(() => window.scrollTo(0, savedY), 30);
        } else {
          window.scrollTo(0, 0);
        }

        // Tu dong nap ngam phan ke tiep khi doc gan het phan hien tai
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

  /* VIEW 3: Full Chapter Index (200 chapters) */
  function renderFullToc() {
    setActiveNav("toc");
    currentChapterNum = null;
    readProgressEl.style.width = "0%";
    document.title = "Mục Lục " + CATALOG.meta.totalChapters + " Chương — Truyền Kỳ Thánh Linh";

    let filterVal = "";
    let vFilter = 0;
    let pFilter = 0;

    function draw() {
      appRoot.innerHTML =
        '<div class="breadcrumb"><a href="#/">Trang Truyện</a> <span>›</span> <span>Mục Lục ' +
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
    document.title = "Từ Điển " + CATALOG.glossary.length + " Chú Giải Tiên Vực — Truyền Kỳ Thánh Linh";

    let q = "";
    appRoot.innerHTML =
      '<div class="breadcrumb"><a href="#/">Trang Truyện</a> <span>›</span> <span>Từ Điển Chú Giải (' +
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
    setActiveNav("outline");
    currentChapterNum = null;
    readProgressEl.style.width = "0%";
    document.title = "Đại Cương Tổng 2.000 Chương — Truyền Kỳ Thánh Linh";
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
          '<div class="breadcrumb"><a href="#/">Trang Truyện</a> <span>›</span> <span>Đại Cương Tổng 2.000 Chương</span></div>' +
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
    const spoilerH2Prefixes = ["PHẦN B2", "PHẦN B4", "PHẦN C", "PHẦN D"];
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
          '<div class="breadcrumb"><a href="#/">Trang Truyện</a> <span>›</span> <a href="#/thu-vien/00">Thư Viện Tiên Vực</a> <span>›</span> <span>' +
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
        " chương, toàn bộ Chú Giải Tiên Vực, Đại Cương 2.000 chương và Thư Viện 00–07.</div>";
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
          if (chHits.length >= 18) break;
        }
      }
      if (chHits.length) {
        totalHits += chHits.length;
        const loadedCount = Object.keys(window.TTTL_PARTS).length;
        html +=
          '<div class="search-group-title">Tiểu Thuyết (200 Chương · Đã nạp toàn văn ' +
          loadedCount +
          "/20 phần)</div>";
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
        : '<div class="search-empty">Chưa thấy kết quả trong phần đã nạp. Hãy bấm <strong>Nạp toàn văn 20 phần</strong> ở trên nếu muốn dò từng câu thoại trong đủ 200 chương.</div>';
  }

  /* Router */
  function handleRoute() {
    closeAllOverlays();
    if (mobileNavEl) mobileNavEl.hidden = true;
    const rawHash = window.location.hash || "#/";
    const hash = rawHash.replace(/^#/, "");

    if (hash === "" || hash === "/") {
      renderHome();
      window.scrollTo(0, 0);
      return;
    }
    const docMatch = hash.match(/^\/doc\/(\d+)/);
    if (docMatch) {
      renderReader(Number(docMatch[1]));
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
    renderHome();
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
          deepLoadBtn.textContent = "Đã nạp đủ 20 phần ✓";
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
      if (e.key === "ArrowLeft" && currentChapterNum > 1) {
        window.location.hash = "#/doc/" + (currentChapterNum - 1);
      } else if (e.key === "ArrowRight" && currentChapterNum < CATALOG.chapters.length) {
        window.location.hash = "#/doc/" + (currentChapterNum + 1);
      }
    }
  });

  applySettings();
  updateHeaderLinks();
  handleRoute();
})();
