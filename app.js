(() => {
  "use strict";

  const LOCAL_EVENTS_KEY = "calendrier_local_events_v1";
  const THEME_KEY = "calendrier_theme_v1";
  const BANNER_DISMISS_KEY = "calendrier_banner_dismissed_v1";

  const DAYS_FR_SHORT = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
  const MONTHS_FR = [
    "janvier", "février", "mars", "avril", "mai", "juin",
    "juillet", "août", "septembre", "octobre", "novembre", "décembre"
  ];
  const MONTHS_FR_SHORT = [
    "janv.", "févr.", "mars", "avr.", "mai", "juin",
    "juil.", "août", "sept.", "oct.", "nov.", "déc."
  ];

  const state = {
    view: "week", // "month" | "week"
    cursorDate: new Date(),
    baseData: null,
    sourcesData: null,
    categories: [],
    catMap: new Map(),
    enabledCats: new Set(),
    baseEvents: [],
    localEvents: [],
    search: "",
    activeDetailEvent: null,
    activeDayIso: null,
    bannerDismissed: false,
  };

  // --- Date helpers ---
  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function toIso(d) {
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function fromIso(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function addDays(d, days) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() + days);
    return x;
  }

  function startOfWeekMonday(d) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const dow = (x.getDay() + 6) % 7; // Mon=0..Sun=6
    x.setDate(x.getDate() - dow);
    return x;
  }

  function getIsoWeek(d) {
    const target = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dayNr = (target.getUTCDay() + 6) % 7;
    target.setUTCDate(target.getUTCDate() - dayNr + 3);
    const firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 4));
    const diff = target - firstThursday;
    return 1 + Math.round(diff / (7 * 86400000));
  }

  function formatDateLongFr(iso) {
    const d = fromIso(iso);
    const weekday = d.toLocaleDateString("fr-FR", { weekday: "long" });
    return `${weekday.charAt(0).toUpperCase() + weekday.slice(1)} ${d.getDate()} ${MONTHS_FR[d.getMonth()]} ${d.getFullYear()}`;
  }

  function formatUpdatedFr(isoStr) {
    if (!isoStr) return "—";
    const dt = new Date(isoStr);
    if (isNaN(dt.getTime())) return isoStr;
    return dt.toLocaleString("fr-FR", {
      day: "2-digit", month: "long", year: "numeric",
      hour: "2-digit", minute: "2-digit"
    });
  }

  function formatDateShortFr(isoStr) {
    if (!isoStr) return "—";
    const dt = new Date(isoStr);
    if (isNaN(dt.getTime())) return isoStr;
    return `${pad2(dt.getDate())}/${pad2(dt.getMonth() + 1)}/${dt.getFullYear()}`;
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  // --- Theme ---
  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = saved || (prefersDark ? "dark" : "light");
    applyTheme(theme);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const btn = document.getElementById("btn-theme");
    if (btn) btn.textContent = theme === "dark" ? "☀️" : "🌙";
    localStorage.setItem(THEME_KEY, theme);
  }

  function isDark() {
    return document.documentElement.getAttribute("data-theme") === "dark";
  }

  // --- Toast ---
  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 2800);
  }

  // --- Local Storage ---
  function loadLocalEvents() {
    try {
      const raw = localStorage.getItem(LOCAL_EVENTS_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.map(e => ({ ...e, _local: true })) : [];
    } catch {
      return [];
    }
  }

  function saveLocalEvents() {
    const clean = state.localEvents.map(({ _local, ...rest }) => rest);
    localStorage.setItem(LOCAL_EVENTS_KEY, JSON.stringify(clean));
    state.bannerDismissed = false;
    sessionStorage.removeItem(BANNER_DISMISS_KEY);
    updateLocalBanner();
  }

  function updateLocalBanner() {
    const banner = document.getElementById("local-banner");
    const text = document.getElementById("local-banner-text");
    const count = state.localEvents.length;
    if (count > 0 && !state.bannerDismissed) {
      text.textContent = `Vous avez ${count} événement${count > 1 ? "s" : ""} ajouté${count > 1 ? "s" : ""} localement dans ce navigateur. Pensez à exporter events.json pour les publier sur GitHub Pages.`;
      banner.classList.remove("hidden");
    } else {
      banner.classList.add("hidden");
    }
  }

  // --- Data Loading ---
  async function loadData() {
    try {
      const [evRes, srcRes] = await Promise.all([
        fetch("./data/events.json", { cache: "no-store" }),
        fetch("./data/sources.json", { cache: "no-store" }).catch(() => null),
      ]);

      if (!evRes.ok) {
        throw new Error(`Impossible de charger ./data/events.json (HTTP ${evRes.status}).`);
      }

      state.baseData = await evRes.json();
      state.sourcesData = srcRes && srcRes.ok ? await srcRes.json() : null;

      state.categories = state.baseData.categories || [];
      state.catMap = new Map(state.categories.map(c => [c.id, c]));
      state.enabledCats = new Set(state.categories.map(c => c.id));
      state.baseEvents = (state.baseData.events || []).map(e => ({ ...e, _local: false }));
      state.localEvents = loadLocalEvents();
      state.bannerDismissed = sessionStorage.getItem(BANNER_DISMISS_KEY) === "1";

      document.getElementById("cal-title").textContent = state.baseData.title || "Mon Calendrier";
      document.title = state.baseData.title || "Mon Calendrier";
      document.getElementById("cal-subtitle").textContent = state.baseData.subtitle || "";
      document.getElementById("meta-updated").textContent =
        `Dernière mise à jour : ${formatUpdatedFr(state.baseData.lastUpdated)}${state.baseData.updatedBy ? " • " + state.baseData.updatedBy : ""}`;

      populateCategorySelect();
      updateLocalBanner();
      render();
    } catch (err) {
      const eb = document.getElementById("error-banner");
      eb.innerHTML = `<strong>Erreur de chargement :</strong> ${escapeHtml(err.message)} Si vous ouvrez le fichier directement en <code>file://</code>, lancez un petit serveur local : <code>python3 -m http.server 8000</code>.`;
      eb.classList.remove("hidden");
    }
  }

  function populateCategorySelect() {
    const sel = document.getElementById("f-category");
    sel.innerHTML = state.categories.map(c =>
      `<option value="${escapeHtml(c.id)}">${escapeHtml(c.icon || "")} ${escapeHtml(c.label)}</option>`
    ).join("");
    if (state.catMap.has("perso")) sel.value = "perso";
  }

  // --- Filtering & Mapping events to dates ---
  function getAllEvents() {
    return [...state.baseEvents, ...state.localEvents];
  }

  function getFilteredEvents() {
    const q = state.search.trim().toLowerCase();
    return getAllEvents().filter(ev => {
      if (!state.enabledCats.has(ev.category)) return false;
      if (q) {
        const hay = `${ev.title} ${ev.description || ""} ${ev.location || ""} ${(ev.tags || []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function expandEventsByDate(events, rangeStartIso, rangeEndIso) {
    const map = new Map();
    for (const ev of events) {
      const start = ev.date;
      const end = ev.endDate && ev.endDate >= ev.date ? ev.endDate : ev.date;
      if (end < rangeStartIso || start > rangeEndIso) continue;

      let cur = fromIso(start < rangeStartIso ? rangeStartIso : start);
      const stop = fromIso(end > rangeEndIso ? rangeEndIso : end);
      while (cur <= stop) {
        const iso = toIso(cur);
        if (!map.has(iso)) map.set(iso, []);
        map.get(iso).push(ev);
        cur = addDays(cur, 1);
      }
    }
    for (const [, list] of map) {
      list.sort((a, b) => {
        if (Boolean(a.allDay) !== Boolean(b.allDay)) return a.allDay ? -1 : 1;
        return (a.startTime || "").localeCompare(b.startTime || "") || a.title.localeCompare(b.title);
      });
    }
    return map;
  }

  function getCategoryStyle(catId) {
    const c = state.catMap.get(catId) || { label: catId, color: "#2563eb", darkColor: "#93c5fd", bg: "#dbeafe", darkBg: "#172554", icon: "📌" };
    return {
      ...c,
      color: isDark() ? (c.darkColor || c.color) : c.color,
      activeBg: isDark() ? (c.darkBg || "#1e293b") : (c.bg || "#e2e8f0"),
    };
  }

  // --- Rendering ---
  function render() {
    renderFilters();
    updatePeriodLabel();
    if (state.view === "month") {
      renderMonthView();
    } else {
      renderWeekView();
    }
  }

  function getVisibleRange() {
    if (state.view === "month") {
      const first = new Date(state.cursorDate.getFullYear(), state.cursorDate.getMonth(), 1);
      const last = new Date(state.cursorDate.getFullYear(), state.cursorDate.getMonth() + 1, 0);
      const gridStart = startOfWeekMonday(first);
      const gridEnd = addDays(startOfWeekMonday(last), 6);
      return { start: gridStart, end: gridEnd, monthStart: first, monthEnd: last };
    } else {
      const start = new Date(state.cursorDate.getFullYear(), state.cursorDate.getMonth(), state.cursorDate.getDate());
      const end = addDays(start, 6);
      return { start, end };
    }
  }

  function renderFilters() {
    const range = getVisibleRange();
    const countStart = toIso(state.view === "month" ? range.monthStart : range.start);
    const countEnd = toIso(state.view === "month" ? range.monthEnd : range.end);

    const counts = new Map();
    for (const ev of getAllEvents()) {
      const end = ev.endDate && ev.endDate >= ev.date ? ev.endDate : ev.date;
      if (end < countStart || ev.date > countEnd) continue;
      counts.set(ev.category, (counts.get(ev.category) || 0) + 1);
    }

    const container = document.getElementById("category-chips");
    container.innerHTML = state.categories.map(c => {
      const active = state.enabledCats.has(c.id);
      const count = counts.get(c.id) || 0;
      return `
        <button type="button" class="chip ${active ? "" : "inactive"}" data-cat="${escapeHtml(c.id)}">
          <span class="chip-dot" style="background:${escapeHtml(c.color)}"></span>
          <span>${escapeHtml(c.icon || "")} ${escapeHtml(c.label)}</span>
          <span class="chip-count">${count}</span>
        </button>
      `;
    }).join("");

    container.querySelectorAll(".chip").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.cat;
        if (state.enabledCats.has(id)) state.enabledCats.delete(id);
        else state.enabledCats.add(id);
        render();
      });
    });
  }

  function updatePeriodLabel() {
    const el = document.getElementById("period-label");
    if (state.view === "month") {
      const m = MONTHS_FR[state.cursorDate.getMonth()];
      el.textContent = `${m} ${state.cursorDate.getFullYear()}`;
    } else {
      const start = new Date(state.cursorDate.getFullYear(), state.cursorDate.getMonth(), state.cursorDate.getDate());
      const end = addDays(start, 6);
      const sameMonth = start.getMonth() === end.getMonth();
      const sameYear = start.getFullYear() === end.getFullYear();
      const rangeStr = sameMonth
        ? `${start.getDate()} – ${end.getDate()} ${MONTHS_FR_SHORT[end.getMonth()]} ${end.getFullYear()}`
        : sameYear
          ? `${start.getDate()} ${MONTHS_FR_SHORT[start.getMonth()]} – ${end.getDate()} ${MONTHS_FR_SHORT[end.getMonth()]} ${end.getFullYear()}`
          : `${start.getDate()} ${MONTHS_FR_SHORT[start.getMonth()]} ${start.getFullYear()} – ${end.getDate()} ${MONTHS_FR_SHORT[end.getMonth()]} ${end.getFullYear()}`;
      el.textContent = `7 prochains jours · ${rangeStr}`;
    }
  }

  function renderMonthView() {
    const root = document.getElementById("calendar-root");
    const todayIso = toIso(new Date());
    const currentMonth = state.cursorDate.getMonth();
    const { start, end } = getVisibleRange();
    const byDate = expandEventsByDate(getFilteredEvents(), toIso(start), toIso(end));

    let html = `<div class="month-header">
      <div class="month-header-cell">Sem.</div>
      ${DAYS_FR_SHORT.map(d => `<div class="month-header-cell">${d}</div>`).join("")}
    </div><div class="month-grid">`;

    let cur = new Date(start);
    while (cur <= end) {
      const wk = getIsoWeek(cur);
      const isEven = wk % 2 === 0;
      html += `<div class="week-num-cell" title="Semaine ${wk} (${isEven ? "paire" : "impaire"})">
        <span>S${wk}</span>
        ${isEven ? `<span class="parity-badge">paire</span>` : ""}
      </div>`;

      for (let i = 0; i < 7; i++) {
        const iso = toIso(cur);
        const outside = cur.getMonth() !== currentMonth;
        const isToday = iso === todayIso;
        const dayEvents = byDate.get(iso) || [];
        const maxShow = 4;
        const visible = dayEvents.slice(0, maxShow);
        const extra = dayEvents.length - visible.length;

        html += `<div class="day-cell ${outside ? "outside" : ""} ${isToday ? "today" : ""}" data-date="${iso}">
          <div class="day-top">
            <span class="day-num">${cur.getDate()}</span>
            <button type="button" class="day-quick-add" data-add-date="${iso}" title="Ajouter le ${iso}" aria-label="Ajouter un événement le ${iso}">+</button>
          </div>
          ${visible.map(ev => {
            const c = getCategoryStyle(ev.category);
            const showCount = Array.isArray(ev.screenings) ? ev.screenings.length : 0;
            const localDot = ev._local ? "● " : "";

            if (ev.movie && ev.movie.posterUrl && showCount > 0) {
              const versions = [...new Set(ev.screenings.map(s => s.version).filter(Boolean))];
              const verText = versions.join("/");
              const tooltip = `${ev.title} — ${ev.screenings.map(s => `${s.cinema} ${s.startTime}${s.version ? " " + s.version : ""}`).join(" • ")}`;
              return `<button type="button" class="event-poster-pill" data-ev-id="${escapeHtml(ev.id)}"
                style="background:${escapeHtml(c.activeBg)};color:${escapeHtml(c.color)}"
                title="${escapeHtml(tooltip)}">
                <img class="pill-poster-img" src="${escapeHtml(ev.movie.posterUrl)}" alt="${escapeHtml(ev.title)}" loading="lazy" />
                <div class="pill-poster-info">
                  <span class="pill-poster-title">${localDot}${escapeHtml(ev.title)}</span>
                  <span class="pill-poster-meta">
                    <span>${escapeHtml(ev.startTime || "")}</span>
                    ${showCount > 1 ? `<span>· ${showCount} cinés</span>` : ""}
                    ${verText ? `<span class="ver-badge">${escapeHtml(verText)}</span>` : ""}
                  </span>
                </div>
              </button>`;
            }

            const timePart = !ev.allDay && ev.startTime ? `<span class="pill-time">${escapeHtml(ev.startTime)}</span>` : "";
            const multiSuffix = showCount > 1 ? ` (${showCount})` : "";
            const tooltip = showCount > 0
              ? `${ev.title} — ${ev.screenings.map(s => `${s.cinema} ${s.startTime}${s.version ? " " + s.version : ""}`).join(" • ")}`
              : `${ev.startTime ? ev.startTime + " " : ""}${ev.title}`;
            return `<button type="button" class="event-pill" data-ev-id="${escapeHtml(ev.id)}"
              style="background:${escapeHtml(c.activeBg)};color:${escapeHtml(c.color)}"
              title="${escapeHtml(tooltip)}">
              <span>${escapeHtml(c.icon || "")}</span>
              ${timePart}
              <span class="pill-title">${localDot}${escapeHtml(ev.title)}${escapeHtml(multiSuffix)}</span>
            </button>`;
          }).join("")}
          ${extra > 0 ? `<button type="button" class="more-btn" data-more-date="${iso}">+${extra} autre${extra > 1 ? "s" : ""}</button>` : ""}
        </div>`;

        cur = addDays(cur, 1);
      }
    }

    html += `</div>`;
    root.innerHTML = html;

    // Bind clicks
    root.querySelectorAll(".event-pill, .event-poster-pill").forEach(btn => {
      btn.addEventListener("click", e => {
        e.stopPropagation();
        openDetailModal(btn.dataset.evId);
      });
    });

    root.querySelectorAll(".day-quick-add").forEach(btn => {
      btn.addEventListener("click", e => {
        e.stopPropagation();
        openFormModal({ date: btn.dataset.addDate });
      });
    });

    root.querySelectorAll(".more-btn").forEach(btn => {
      btn.addEventListener("click", e => {
        e.stopPropagation();
        openDayModal(btn.dataset.moreDate, byDate.get(btn.dataset.moreDate) || []);
      });
    });

    root.querySelectorAll(".day-cell").forEach(cell => {
      cell.addEventListener("click", () => {
        const iso = cell.dataset.date;
        const list = byDate.get(iso) || [];
        if (list.length > 0) openDayModal(iso, list);
        else openFormModal({ date: iso });
      });
    });
  }

  function renderEventCardHtml(ev, showCategoryLabel = false) {
    const c = getCategoryStyle(ev.category);
    const hasMovie = ev.movie && Array.isArray(ev.screenings) && ev.screenings.length > 0;

    if (hasMovie) {
      const poster = ev.movie.posterUrl
        ? `<img class="week-movie-poster" src="${escapeHtml(ev.movie.posterUrl)}" alt="${escapeHtml(ev.title)}" loading="lazy" />`
        : "";
      const showsHtml = ev.screenings.map(sh => {
        const shortCin = sh.cinema.replace(/^UGC Ciné Cité\s+/i, "").replace(/^UGC\s+/i, "");
        return `<div class="week-show-row">
          <strong>${escapeHtml(shortCin)}</strong>
          <span>${escapeHtml(sh.startTime)}${sh.endTime ? "–" + escapeHtml(sh.endTime) : ""}</span>
          ${sh.version ? `<span class="ver-badge">${escapeHtml(sh.version)}</span>` : ""}
        </div>`;
      }).join("");
      const metaBits = [ev.movie.duration, ev.movie.releaseDate ? ev.movie.releaseDate.slice(-4) : ""].filter(Boolean).join(" · ");
      return `<button type="button" class="week-event-card week-movie-card" data-ev-id="${escapeHtml(ev.id)}"
        style="background:${escapeHtml(c.activeBg)};color:${escapeHtml(c.color)}">
        ${poster}
        <div class="week-movie-content">
          <span class="week-event-time">${escapeHtml(c.icon || "")} ${escapeHtml(showCategoryLabel ? c.label : (ev.movie.label || "Cinéma"))}${metaBits ? " · " + escapeHtml(metaBits) : ""}</span>
          <span class="week-event-title">${escapeHtml(ev.title)}</span>
        </div>
        <div class="week-movie-shows ${ev.screenings.length === 1 ? "single" : ""}">${showsHtml}</div>
      </button>`;
    }

    const timeText = ev.allDay
      ? "Journée entière"
      : `${ev.startTime || ""}${ev.endTime ? " – " + ev.endTime : ""}`;
    return `<button type="button" class="week-event-card" data-ev-id="${escapeHtml(ev.id)}"
      style="background:${escapeHtml(c.activeBg)};color:${escapeHtml(c.color)}">
      <span class="week-event-time">${escapeHtml(c.icon || "")} ${showCategoryLabel ? escapeHtml(c.label) + " · " : ""}${escapeHtml(timeText)}${ev._local ? " · Local" : ""}</span>
      <span class="week-event-title">${escapeHtml(ev.title)}</span>
      ${ev.location ? `<span class="week-event-loc">📍 ${escapeHtml(ev.location)}</span>` : ""}
    </button>`;
  }

  function renderWeekView() {
    const root = document.getElementById("calendar-root");
    const todayIso = toIso(new Date());
    const { start, end } = getVisibleRange();
    const wkStart = getIsoWeek(start);
    const wkEnd = getIsoWeek(end);
    const wkLabel = wkStart === wkEnd ? `S${wkStart}` : `S${wkStart} – S${wkEnd}`;
    const byDate = expandEventsByDate(getFilteredEvents(), toIso(start), toIso(end));

    let html = `<div class="week-meta-bar">
      <span>Semaines : <strong>${wkLabel}</strong></span>
      <span>Jours pairs affichés avec <span class="parity-badge">paire</span></span>
    </div>`;

    html += `<div class="week-grid">`;
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, i);
      const iso = toIso(d);
      const isToday = iso === todayIso;
      const dowIdx = (d.getDay() + 6) % 7;
      const wk = getIsoWeek(d);
      const isEven = wk % 2 === 0;
      const list = byDate.get(iso) || [];

      html += `<div class="week-col ${isToday ? "today" : ""}">
        <div class="week-col-header">
          <div class="week-day-info">
            <span class="week-day-name">${DAYS_FR_SHORT[dowIdx]} · S${wk}${isEven ? ' <span class="parity-badge">paire</span>' : ""}</span>
            <span class="week-day-num">${isToday ? "Aujourd'hui · " : ""}${d.getDate()} ${MONTHS_FR_SHORT[d.getMonth()]}</span>
          </div>
          <button type="button" class="week-add-btn" data-add-date="${iso}" title="Ajouter le ${iso}">+</button>
        </div>
        <div class="week-events">
          ${list.length === 0 ? `<div class="week-empty">Rien de prévu</div>` : list.map(ev => renderEventCardHtml(ev, false)).join("")}
        </div>
      </div>`;
    }
    html += `</div>`;
    root.innerHTML = html;

    root.querySelectorAll(".week-event-card").forEach(btn => {
      btn.addEventListener("click", () => openDetailModal(btn.dataset.evId));
    });
    root.querySelectorAll(".week-add-btn").forEach(btn => {
      btn.addEventListener("click", () => openFormModal({ date: btn.dataset.addDate }));
    });
  }

  // --- Modals ---
  function openModal(id) {
    document.getElementById(id).classList.remove("hidden");
  }

  function closeModal(id) {
    document.getElementById(id).classList.add("hidden");
  }

  function openDayModal(iso, list) {
    state.activeDayIso = iso;
    const d = fromIso(iso);
    const wk = getIsoWeek(d);
    document.getElementById("day-modal-title").textContent = formatDateLongFr(iso);
    document.getElementById("day-modal-sub").textContent = `Semaine ${wk} (${wk % 2 === 0 ? "paire" : "impaire"}) · ${list.length} événement${list.length > 1 ? "s" : ""}`;

    const container = document.getElementById("day-modal-list");
    container.innerHTML = list.map(ev => renderEventCardHtml(ev, true)).join("");

    container.querySelectorAll(".week-event-card").forEach(btn => {
      btn.addEventListener("click", () => {
        closeModal("day-modal");
        openDetailModal(btn.dataset.evId);
      });
    });

    openModal("day-modal");
  }

  function openDetailModal(evId) {
    const ev = getAllEvents().find(e => e.id === evId);
    if (!ev) return;
    state.activeDetailEvent = ev;
    const c = getCategoryStyle(ev.category);
    const dialog = document.getElementById("detail-modal-dialog");
    const hasMovie = ev.movie && Array.isArray(ev.screenings) && ev.screenings.length > 0;
    dialog.classList.toggle("modal-movie", hasMovie);

    const catBadge = document.getElementById("detail-cat-badge");
    catBadge.textContent = `${c.icon || ""} ${c.label}`;
    catBadge.style.background = c.activeBg;
    catBadge.style.color = c.color;

    document.getElementById("detail-local-badge").classList.toggle("hidden", !ev._local);

    const body = dialog.querySelector(".detail-body");
    if (hasMovie) {
      const m = ev.movie;
      const showsHtml = ev.screenings.map(sh => `
        <div class="screening-card">
          <div class="screening-card-left">
            <span class="screening-cinema">${escapeHtml(sh.cinema)}</span>
            <div class="screening-details">
              <span class="screening-time">${escapeHtml(sh.startTime)}${sh.endTime ? ` (fin ${escapeHtml(sh.endTime)})` : ""}</span>
              ${sh.version ? `<span class="ver-badge">${escapeHtml(sh.version)}</span>` : ""}
              ${sh.room ? `<span>🪑 ${escapeHtml(sh.room)}</span>` : ""}
              ${sh.label ? `<span>• ${escapeHtml(sh.label)}</span>` : ""}
            </div>
          </div>
          ${sh.bookingUrl ? `<a class="btn-book" href="${escapeHtml(sh.bookingUrl)}" target="_blank" rel="noopener noreferrer">Réserver ↗</a>` : ""}
        </div>
      `).join("");

      body.innerHTML = `
        <div class="movie-detail-layout">
          <div class="movie-poster-wrap">
            ${m.label ? `<span class="movie-label-badge">${escapeHtml(m.label)}</span>` : ""}
            ${m.posterUrl ? `<img src="${escapeHtml(m.posterUrl)}" alt="${escapeHtml(ev.title)}" />` : ""}
          </div>
          <div class="movie-info">
            <h3 id="detail-title">${escapeHtml(ev.title)}</h3>
            <div class="movie-meta-line">📅 ${escapeHtml(formatDateLongFr(ev.date))}</div>
            ${m.releaseDate ? `<div class="movie-meta-line">Sortie le <strong>${escapeHtml(m.releaseDate)}</strong></div>` : ""}
            ${(m.genres || m.duration) ? `<div class="movie-meta-line"><strong>${escapeHtml([m.genres, m.duration ? `(${m.duration})` : ""].filter(Boolean).join(" "))}</strong></div>` : ""}
            ${m.director ? `<div class="movie-meta-line">De <strong>${escapeHtml(m.director)}</strong></div>` : ""}
            ${m.cast ? `<div class="movie-meta-line">Avec ${escapeHtml(m.cast)}</div>` : ""}
            ${m.synopsis ? `<p class="movie-synopsis">${escapeHtml(m.synopsis)}</p>` : ""}
          </div>
        </div>
        <h4 class="screenings-section-title">Séances (${ev.screenings.length} cinéma${ev.screenings.length > 1 ? "s" : ""})</h4>
        <div class="screenings-list">${showsHtml}</div>
        <div class="detail-tags">${(ev.tags || []).map(t => `<span class="tag">#${escapeHtml(t)}</span>`).join("")}</div>
        ${ev.sourceUrl ? `<a class="source-link" href="${escapeHtml(ev.sourceUrl)}" target="_blank" rel="noopener noreferrer">Voir la fiche UGC ↗</a>` : ""}
      `;
    } else {
      const metaLines = [];
      const dateLine = ev.endDate && ev.endDate !== ev.date
        ? `📅 Du ${formatDateLongFr(ev.date)} au ${formatDateLongFr(ev.endDate)}`
        : `📅 ${formatDateLongFr(ev.date)}`;
      metaLines.push(dateLine);
      if (ev.allDay) metaLines.push("🕒 Journée entière");
      else if (ev.startTime) metaLines.push(`🕒 ${ev.startTime}${ev.endTime ? " – " + ev.endTime : ""}`);
      if (ev.location) metaLines.push(`📍 ${ev.location}`);

      body.innerHTML = `
        <h3 id="detail-title">${escapeHtml(ev.title)}</h3>
        <div id="detail-meta" class="detail-meta">${metaLines.map(l => `<div>${escapeHtml(l)}</div>`).join("")}</div>
        ${ev.description ? `<p id="detail-desc" class="detail-desc">${escapeHtml(ev.description)}</p>` : ""}
        ${ev.tags && ev.tags.length ? `<div id="detail-tags" class="detail-tags">${ev.tags.map(t => `<span class="tag">#${escapeHtml(t)}</span>`).join("")}</div>` : ""}
        ${ev.sourceUrl ? `<a id="detail-source-link" class="source-link" href="${escapeHtml(ev.sourceUrl)}" target="_blank" rel="noopener noreferrer">Ouvrir la source ↗</a>` : ""}
      `;
    }

    document.getElementById("detail-local-actions").classList.toggle("hidden", !ev._local);
    openModal("detail-modal");
  }

  function openFormModal(prefill = {}) {
    const isEdit = Boolean(prefill.id);
    document.getElementById("form-modal-title").textContent = isEdit ? "Modifier l'événement" : "Ajouter un événement";
    document.getElementById("f-id").value = prefill.id || "";
    document.getElementById("f-title").value = prefill.title || "";
    document.getElementById("f-category").value = prefill.category || (state.catMap.has("perso") ? "perso" : (state.categories[0]?.id || "perso"));
    document.getElementById("f-date").value = prefill.date || toIso(new Date());
    document.getElementById("f-end-date").value = prefill.endDate || "";
    const allDay = prefill.allDay !== undefined ? Boolean(prefill.allDay) : true;
    document.getElementById("f-all-day").checked = allDay;
    document.getElementById("f-start-time").value = prefill.startTime || "";
    document.getElementById("f-end-time").value = prefill.endTime || "";
    document.getElementById("f-location").value = prefill.location || "";
    document.getElementById("f-description").value = prefill.description || "";
    document.getElementById("f-source-url").value = prefill.sourceUrl || "";
    document.getElementById("f-times-row").classList.toggle("hidden", allDay);
    openModal("form-modal");
    setTimeout(() => document.getElementById("f-title").focus(), 40);
  }

  function openSourcesModal() {
    const body = document.getElementById("sources-body");
    const sources = state.sourcesData?.sources || [];
    const freqLabels = { daily: "Quotidien", weekly: "Hebdomadaire", monthly: "Mensuel" };
    const now = new Date();

    function computeNextUpdate(s) {
      if (s.nextUpdate) return new Date(s.nextUpdate);
      if (!s.lastUpdated) return null;
      const d = new Date(s.lastUpdated);
      if (isNaN(d.getTime())) return null;
      if (s.frequency === "daily") d.setDate(d.getDate() + 1);
      else if (s.frequency === "weekly") d.setDate(d.getDate() + 7);
      else if (s.frequency === "monthly") d.setMonth(d.getMonth() + 1);
      return d;
    }

    let html = sources.map(s => {
      const lastStr = s.lastUpdated ? formatDateShortFr(s.lastUpdated) : "—";
      const nextDate = computeNextUpdate(s);
      const nextStr = nextDate && !isNaN(nextDate.getTime()) ? formatDateShortFr(nextDate.toISOString()) : "—";
      const isDue = nextDate && !isNaN(nextDate.getTime()) && nextDate <= now;

      let linksHtml = "";
      if (Array.isArray(s.urls) && s.urls.length > 0) {
        linksHtml = s.urls.map((u, idx) => {
          const label = (s.cinemas && s.cinemas[idx]) ? s.cinemas[idx] : `Lien ${idx + 1}`;
          return `<a class="source-link" href="${escapeHtml(u)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)} ↗</a>`;
        }).join("");
      } else if (s.url) {
        linksHtml = `<a class="source-link" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">Site web ↗</a>`;
      }
      if (s.pdfUrl) {
        linksHtml += `<a class="source-link" href="${escapeHtml(s.pdfUrl)}" target="_blank" rel="noopener noreferrer">Calendrier PDF ↗</a>`;
      }

      return `
      <div class="source-item">
        <div class="source-item-head">
          <h4>${escapeHtml(s.name)}</h4>
          <span class="source-freq">${escapeHtml(freqLabels[s.frequency] || s.frequency || "")}</span>
        </div>
        <p>${escapeHtml(s.instructions || "")}</p>
        <div class="source-dates">
          <div><span class="source-date-label">Actualisé le :</span> <strong>${escapeHtml(lastStr)}</strong></div>
          <div><span class="source-date-label">Prochaine MAJ :</span> <strong class="${isDue ? "source-due" : ""}">${escapeHtml(nextStr)}${isDue ? " (à faire)" : ""}</strong></div>
        </div>
        <div class="source-links">${linksHtml}</div>
      </div>`;
    }).join("");

    html += `<div class="sources-info-box">
      <strong>Dernière mise à jour du fichier :</strong> ${escapeHtml(formatUpdatedFr(state.baseData?.lastUpdated))}<br/>
      <strong>Source de la MAJ :</strong> ${escapeHtml(state.baseData?.updatedBy || "—")}<br/>
      <strong>Total événements publiés :</strong> ${state.baseEvents.length} (+ ${state.localEvents.length} local${state.localEvents.length > 1 ? "s" : ""})<br/>
      Pour qu'une IA mette à jour ce calendrier chaque jour, demandez-lui de suivre <code>AI_GUIDE.md</code> et de mettre à jour <code>data/events.json</code>.
    </div>`;

    body.innerHTML = html;
    openModal("sources-modal");
  }

  // --- Export / Import ---
  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function buildMergedJson() {
    const all = getAllEvents().map(({ _local, ...rest }) => rest);
    all.sort((a, b) => a.date.localeCompare(b.date) || (a.startTime || "").localeCompare(b.startTime || "") || a.title.localeCompare(b.title));
    return {
      ...state.baseData,
      lastUpdated: new Date().toISOString(),
      updatedBy: "Export manuel depuis l'interface web",
      events: all,
    };
  }

  function exportJson() {
    const merged = buildMergedJson();
    downloadFile("events.json", JSON.stringify(merged, null, 2), "application/json;charset=utf-8");
    showToast("events.json téléchargé !");
  }

  async function copyLocalJson() {
    const clean = state.localEvents.map(({ _local, ...rest }) => rest);
    if (clean.length === 0) {
      showToast("Aucun ajout local à copier.");
      return;
    }
    try {
      await navigator.clipboard.writeText(JSON.stringify(clean, null, 2));
      showToast(`${clean.length} événement(s) copié(s) !`);
    } catch {
      downloadFile("local-events.json", JSON.stringify(clean, null, 2), "application/json;charset=utf-8");
      showToast("Fichier local-events.json téléchargé !");
    }
  }

  function exportIcs() {
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Mon Calendrier Perso//FR",
      "CALSCALE:GREGORIAN",
      `X-WR-CALNAME:${(state.baseData?.title || "Mon Calendrier").replace(/\n/g, " ")}`,
    ];
    for (const ev of getFilteredEvents()) {
      const uid = `${ev.id}@calendrier-perso`;
      lines.push("BEGIN:VEVENT");
      lines.push(`UID:${uid}`);
      if (ev.allDay || !ev.startTime) {
        const dtStart = ev.date.replace(/-/g, "");
        const endDate = addDays(fromIso(ev.endDate || ev.date), 1);
        const dtEnd = toIso(endDate).replace(/-/g, "");
        lines.push(`DTSTART;VALUE=DATE:${dtStart}`);
        lines.push(`DTEND;VALUE=DATE:${dtEnd}`);
      } else {
        const dtStart = `${ev.date.replace(/-/g, "")}T${ev.startTime.replace(":", "")}00`;
        const endT = ev.endTime || ev.startTime;
        const dtEnd = `${(ev.endDate || ev.date).replace(/-/g, "")}T${endT.replace(":", "")}00`;
        lines.push(`DTSTART;TZID=Europe/Paris:${dtStart}`);
        lines.push(`DTEND;TZID=Europe/Paris:${dtEnd}`);
      }
      lines.push(`SUMMARY:${ev.title.replace(/\n/g, " ")}`);
      if (ev.location) lines.push(`LOCATION:${ev.location.replace(/\n/g, " ")}`);
      if (ev.description) lines.push(`DESCRIPTION:${ev.description.replace(/\n/g, "\\n")}`);
      if (ev.sourceUrl) lines.push(`URL:${ev.sourceUrl}`);
      lines.push("END:VEVENT");
    }
    lines.push("END:VCALENDAR");
    downloadFile("calendrier.ics", lines.join("\r\n"), "text/calendar;charset=utf-8");
    showToast("Fichier calendrier.ics exporté !");
  }

  // --- Wire Events ---
  function bindEvents() {
    document.getElementById("btn-theme").addEventListener("click", () => {
      applyTheme(isDark() ? "light" : "dark");
      render();
    });

    document.getElementById("view-month").addEventListener("click", () => {
      state.view = "month";
      document.getElementById("view-month").classList.add("active");
      document.getElementById("view-week").classList.remove("active");
      document.getElementById("view-month").setAttribute("aria-selected", "true");
      document.getElementById("view-week").setAttribute("aria-selected", "false");
      render();
    });

    document.getElementById("view-week").addEventListener("click", () => {
      state.view = "week";
      document.getElementById("view-week").classList.add("active");
      document.getElementById("view-month").classList.remove("active");
      document.getElementById("view-week").setAttribute("aria-selected", "true");
      document.getElementById("view-month").setAttribute("aria-selected", "false");
      render();
    });

    document.getElementById("btn-prev").addEventListener("click", () => {
      if (state.view === "month") {
        state.cursorDate = new Date(state.cursorDate.getFullYear(), state.cursorDate.getMonth() - 1, 1);
      } else {
        state.cursorDate = addDays(state.cursorDate, -7);
      }
      render();
    });

    document.getElementById("btn-next").addEventListener("click", () => {
      if (state.view === "month") {
        state.cursorDate = new Date(state.cursorDate.getFullYear(), state.cursorDate.getMonth() + 1, 1);
      } else {
        state.cursorDate = addDays(state.cursorDate, 7);
      }
      render();
    });

    document.getElementById("btn-today").addEventListener("click", () => {
      state.cursorDate = new Date();
      render();
    });

    document.getElementById("search-input").addEventListener("input", e => {
      state.search = e.target.value;
      render();
    });

    document.getElementById("btn-filter-all").addEventListener("click", () => {
      state.enabledCats = new Set(state.categories.map(c => c.id));
      render();
    });

    document.getElementById("btn-filter-none").addEventListener("click", () => {
      state.enabledCats.clear();
      render();
    });

    const addBtn = document.getElementById("btn-add-event");
    if (addBtn) {
      addBtn.addEventListener("click", () => {
        openFormModal({ date: toIso(state.cursorDate) });
      });
    }

    document.getElementById("day-modal-add").addEventListener("click", () => {
      closeModal("day-modal");
      openFormModal({ date: state.activeDayIso || toIso(new Date()) });
    });

    document.getElementById("btn-sources").addEventListener("click", openSourcesModal);

    // Dropdown menu
    const exportBtn = document.getElementById("btn-export-menu");
    const exportMenu = document.getElementById("export-menu");
    exportBtn.addEventListener("click", e => {
      e.stopPropagation();
      const open = exportMenu.classList.toggle("hidden") === false;
      exportBtn.setAttribute("aria-expanded", String(open));
    });
    document.addEventListener("click", () => {
      exportMenu.classList.add("hidden");
      exportBtn.setAttribute("aria-expanded", "false");
    });

    document.getElementById("act-export-json").addEventListener("click", exportJson);
    document.getElementById("btn-banner-export").addEventListener("click", exportJson);
    document.getElementById("btn-banner-dismiss").addEventListener("click", () => {
      state.bannerDismissed = true;
      sessionStorage.setItem(BANNER_DISMISS_KEY, "1");
      updateLocalBanner();
    });
    document.getElementById("act-copy-json").addEventListener("click", copyLocalJson);
    document.getElementById("act-export-ics").addEventListener("click", exportIcs);

    document.getElementById("act-import-json").addEventListener("click", () => {
      document.getElementById("file-import-input").click();
    });

    document.getElementById("file-import-input").addEventListener("change", async e => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const incoming = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.events) ? parsed.events : []);
        const baseIds = new Set(state.baseEvents.map(ev => ev.id));
        const localIds = new Set(state.localEvents.map(ev => ev.id));
        let added = 0;
        for (const item of incoming) {
          if (!item || !item.title || !item.date) continue;
          const id = item.id || `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          if (baseIds.has(id) || localIds.has(id)) continue;
          state.localEvents.push({ ...item, id, category: item.category || "perso", _local: true });
          localIds.add(id);
          added++;
        }
        saveLocalEvents();
        render();
        showToast(`${added} nouvel(s) événement(s) importé(s).`);
      } catch {
        showToast("Fichier JSON invalide.");
      } finally {
        e.target.value = "";
      }
    });

    document.getElementById("act-reset-local").addEventListener("click", () => {
      if (state.localEvents.length === 0) {
        showToast("Aucun ajout local à effacer.");
        return;
      }
      if (!confirm("Effacer tous les événements ajoutés localement dans ce navigateur ?")) return;
      state.localEvents = [];
      saveLocalEvents();
      render();
      showToast("Ajouts locaux effacés.");
    });

    // Form
    document.getElementById("f-all-day").addEventListener("change", e => {
      document.getElementById("f-times-row").classList.toggle("hidden", e.target.checked);
    });

    document.getElementById("event-form").addEventListener("submit", e => {
      e.preventDefault();
      const id = document.getElementById("f-id").value || `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const allDay = document.getElementById("f-all-day").checked;
      const ev = {
        id,
        title: document.getElementById("f-title").value.trim(),
        category: document.getElementById("f-category").value,
        date: document.getElementById("f-date").value,
        allDay,
        _local: true,
      };
      const endDate = document.getElementById("f-end-date").value;
      if (endDate && endDate > ev.date) ev.endDate = endDate;
      if (!allDay) {
        const st = document.getElementById("f-start-time").value;
        const et = document.getElementById("f-end-time").value;
        if (st) ev.startTime = st;
        if (et) ev.endTime = et;
      }
      const loc = document.getElementById("f-location").value.trim();
      if (loc) ev.location = loc;
      const desc = document.getElementById("f-description").value.trim();
      if (desc) ev.description = desc;
      const url = document.getElementById("f-source-url").value.trim();
      if (url) ev.sourceUrl = url;

      const idx = state.localEvents.findIndex(x => x.id === id);
      if (idx >= 0) {
        state.localEvents[idx] = ev;
        showToast("Événement modifié.");
      } else {
        state.localEvents.push(ev);
        showToast("Événement ajouté localement.");
      }
      saveLocalEvents();
      closeModal("form-modal");
      state.cursorDate = fromIso(ev.date);
      render();
    });

    // Detail edit/delete
    document.getElementById("btn-edit-event").addEventListener("click", () => {
      if (!state.activeDetailEvent || !state.activeDetailEvent._local) return;
      const ev = state.activeDetailEvent;
      closeModal("detail-modal");
      openFormModal(ev);
    });

    document.getElementById("btn-delete-event").addEventListener("click", () => {
      if (!state.activeDetailEvent || !state.activeDetailEvent._local) return;
      if (!confirm(`Supprimer « ${state.activeDetailEvent.title} » ?`)) return;
      state.localEvents = state.localEvents.filter(x => x.id !== state.activeDetailEvent.id);
      saveLocalEvents();
      closeModal("detail-modal");
      render();
      showToast("Événement supprimé.");
    });

    // Close modals via [data-close], backdrop click, Escape
    document.querySelectorAll("[data-close]").forEach(btn => {
      btn.addEventListener("click", () => closeModal(btn.dataset.close));
    });
    document.querySelectorAll(".modal-backdrop").forEach(bd => {
      bd.addEventListener("click", e => {
        if (e.target === bd) bd.classList.add("hidden");
      });
    });
    document.addEventListener("keydown", e => {
      if (e.key === "Escape") {
        document.querySelectorAll(".modal-backdrop").forEach(bd => bd.classList.add("hidden"));
      }
    });
  }

  // Boot
  initTheme();
  bindEvents();
  loadData();
})();
