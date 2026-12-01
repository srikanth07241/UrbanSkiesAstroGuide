(function () {
  const MONTH_ORDER = [
    { key: "january", label: "January", index: 0 },
    { key: "february", label: "February", index: 1 },
    { key: "march", label: "March", index: 2 },
    { key: "april", label: "April", index: 3 },
    { key: "may", label: "May", index: 4 },
    { key: "june", label: "June", index: 5 },
    { key: "july", label: "July", index: 6 },
    { key: "august", label: "August", index: 7 },
    { key: "september", label: "September", index: 8 },
    { key: "october", label: "October", index: 9 },
    { key: "november", label: "November", index: 10 },
    { key: "december", label: "December", index: 11 }
  ];

  // Standard horizon refraction for rise/set events: -0°34' (-0.5667 deg)
  const HORIZON_REFRACTION_DEG = -0.5667;

  const now = new Date();
  const currentMonthIndex = now.getMonth();
  const currentYear = now.getFullYear();
  const currentDay = now.getDate();

  let activeView = "calendar"; // "calendar" | "day"
  let selectedYear = currentYear;
  let dayPickerState = {
    year: currentYear,
    monthIndex: currentMonthIndex,
    day: currentDay,
    scope: "qualifying", // "qualifying" | "all_visible" | "all_200"
    sortMode: "window" // "window" | "peak_alt" | "ideal_start" | "visibility_high" | "difficulty_easy"
  };

  let masterList = [];
  let masterMap = new Map();
  let monthlyData = null;
  let computedScheduleCache = new Map();
  let monthSortModes = new Map();

  let observer = {
    city: "Hyderabad",
    latitude_deg: 17.39,
    longitude_deg: 78.49,
    timezone: "Asia/Kolkata",
    night_start: "19:30",
    night_end: "04:30"
  };

  const expandedTargets = new Map(); // rowId -> { target, entry, dayInfo }
  let liveTickerId = null;

  // DOM elements
  const monthsContainer = document.getElementById("monthsContainer");
  const dayResultsContainer = document.getElementById("dayResultsContainer");
  const calendarViewTab = document.getElementById("calendarViewTab");
  const dayViewTab = document.getElementById("dayViewTab");
  const calendarViewPanel = document.getElementById("calendarViewPanel");
  const dayViewPanel = document.getElementById("dayViewPanel");

  const searchInput = document.getElementById("searchInput");
  const clearSearchBtn = document.getElementById("clearSearchBtn");
  const globalYearSelect = document.getElementById("globalYearSelect");
  const typeFilterSelect = document.getElementById("typeFilterSelect");
  const filterSelect = document.getElementById("filterSelect");
  const statusSummary = document.getElementById("statusSummary");
  const observerSubtitle = document.getElementById("observerSubtitle");

  const sitePresetSelect = document.getElementById("sitePresetSelect");
  const latInput = document.getElementById("latInput");
  const lonInput = document.getElementById("lonInput");
  const nightStartInput = document.getElementById("nightStartInput");
  const nightEndInput = document.getElementById("nightEndInput");
  const applyObserverBtn = document.getElementById("applyObserverBtn");

  const dayYearSelect = document.getElementById("dayYearSelect");
  const dayMonthSelect = document.getElementById("dayMonthSelect");
  const dayDateSelect = document.getElementById("dayDateSelect");
  const dayScopeSelect = document.getElementById("dayScopeSelect");
  const getDayObjectsBtn = document.getElementById("getDayObjectsBtn");
  const daySetTodayBtn = document.getElementById("daySetTodayBtn");
  const daySetTomorrowBtn = document.getElementById("daySetTomorrowBtn");

  function populateYearOptions(selectEl, chosenYear) {
    if (!selectEl) return;
    const startYear = Math.min(2025, currentYear - 1);
    const endYear = Math.max(2032, currentYear + 6);
    const opts = [];
    for (let y = startYear; y <= endYear; y++) {
      opts.push(`<option value="${y}" ${y === chosenYear ? "selected" : ""}>${y}</option>`);
    }
    selectEl.innerHTML = opts.join("");
  }

  function populateDayPickerControls() {
    populateYearOptions(dayYearSelect, dayPickerState.year);
    if (dayMonthSelect) {
      dayMonthSelect.innerHTML = MONTH_ORDER.map(
        (m) => `<option value="${m.index}" ${m.index === dayPickerState.monthIndex ? "selected" : ""}>${m.label}</option>`
      ).join("");
    }
    populateDayOfMonthOptions();
    if (dayScopeSelect) {
      dayScopeSelect.value = dayPickerState.scope;
    }
  }

  function populateDayOfMonthOptions() {
    if (!dayDateSelect) return;
    const maxDays = new Date(dayPickerState.year, dayPickerState.monthIndex + 1, 0).getDate();
    if (dayPickerState.day > maxDays) {
      dayPickerState.day = maxDays;
    }
    const opts = [];
    for (let d = 1; d <= maxDays; d++) {
      const dt = new Date(dayPickerState.year, dayPickerState.monthIndex, d);
      const wkday = dt.toLocaleDateString("en-US", { weekday: "short" });
      opts.push(`<option value="${d}" ${d === dayPickerState.day ? "selected" : ""}>${String(d).padStart(2, "0")} (${wkday})</option>`);
    }
    dayDateSelect.innerHTML = opts.join("");
  }

  function updateObserverHeaderText() {
    if (!observerSubtitle) return;
    const latStr = `${Math.abs(observer.latitude_deg).toFixed(2)}°${observer.latitude_deg >= 0 ? "N" : "S"}`;
    const lonStr = `${Math.abs(observer.longitude_deg).toFixed(2)}°${observer.longitude_deg >= 0 ? "E" : "W"}`;
    observerSubtitle.innerHTML = `${escapeHtml(observer.city)} (${latStr}, ${lonStr}) &bull; Night Window: ${escapeHtml(observer.night_start)}–${escapeHtml(observer.night_end)} IST &bull; Visibility Scale: 1 (Low) – 10 (High)`;
  }

  async function init() {
    populateYearOptions(globalYearSelect, selectedYear);
    populateDayPickerControls();

    try {
      const [masterRes, monthlyRes] = await Promise.all([
        fetch("./data/master_catalog.json"),
        fetch("./data/monthly_visibility.json")
      ]);

      if (!masterRes.ok || !monthlyRes.ok) {
        throw new Error("Could not load JSON data files. Serve over HTTP (e.g., python3 -m http.server 8080).");
      }

      const masterJson = await masterRes.json();
      monthlyData = await monthlyRes.json();

      if (monthlyData?.schedule_metadata?.location) {
        observer.city = monthlyData.schedule_metadata.location.city || observer.city;
        observer.latitude_deg = monthlyData.schedule_metadata.location.latitude_deg ?? observer.latitude_deg;
        observer.longitude_deg = monthlyData.schedule_metadata.location.longitude_deg ?? observer.longitude_deg;
        observer.timezone = monthlyData.schedule_metadata.location.timezone || observer.timezone;
      }

      latInput.value = observer.latitude_deg;
      lonInput.value = observer.longitude_deg;
      updateObserverHeaderText();

      masterList = masterJson.targets || [];
      masterList.forEach((t) => masterMap.set(t.id, t));

      renderActiveView();
      startLiveTicker();
    } catch (err) {
      monthsContainer.innerHTML = `
        <div class="empty-state">
          <h3 style="color:#fb7185; margin-bottom:0.5rem;">Unable to Load External JSON Data</h3>
          <p>${escapeHtml(err.message)}</p>
          <p style="margin-top:0.5rem; font-size:0.8rem; color:#94a3b8;">
            Tip: Run <code>python3 -m http.server 8080</code> inside the project folder and open <code>http://localhost:8080</code>.
          </p>
        </div>
      `;
    }
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function parseHmToMinutes(hmStr, fallbackMins) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hmStr || "").trim());
    if (!m) return fallbackMins;
    const h = Math.max(0, Math.min(23, parseInt(m[1], 10)));
    const min = Math.max(0, Math.min(59, parseInt(m[2], 10)));
    return h * 60 + min;
  }

  function getNightWindowOffsetsFromNoonIst() {
    const startMin = parseHmToMinutes(observer.night_start, 19 * 60 + 30);
    const endMin = parseHmToMinutes(observer.night_end, 4 * 60 + 30);
    const noonMin = 12 * 60;

    let startOffsetMin = startMin - noonMin;
    if (startOffsetMin < 0) startOffsetMin += 24 * 60;

    let endOffsetMin = endMin - noonMin;
    while (endOffsetMin <= startOffsetMin) {
      endOffsetMin += 24 * 60;
    }

    return {
      startOffsetHours: startOffsetMin / 60,
      endOffsetHours: endOffsetMin / 60
    };
  }

  // --- Astronomical Math (J2000 -> JNow Precession + Nutation + Atmospheric Refraction) ---
  function getRaDeg(target) {
    if (typeof target.coordinates?.ra_deg === "number") return target.coordinates.ra_deg;
    const s = String(target.coordinates?.ra || "");
    const h = /(\d+(?:\.\d+)?)h/.exec(s);
    const m = /(\d+(?:\.\d+)?)m/.exec(s);
    const sec = /(\d+(?:\.\d+)?)s/.exec(s);
    const hrs = (h ? parseFloat(h[1]) : 0) + (m ? parseFloat(m[1]) / 60 : 0) + (sec ? parseFloat(sec[1]) / 3600 : 0);
    return hrs * 15;
  }

  function getDecDeg(target) {
    if (typeof target.coordinates?.dec_deg === "number") return target.coordinates.dec_deg;
    const s = String(target.coordinates?.dec || "").trim();
    const sign = s.startsWith("-") ? -1 : 1;
    const d = /(-?\d+(?:\.\d+)?)[°d]/.exec(s);
    const m = /(\d+(?:\.\d+)?)[′']/.exec(s);
    const sec = /(\d+(?:\.\d+)?)[″"]/.exec(s);
    const absDeg = Math.abs(d ? parseFloat(d[1]) : 0) + (m ? parseFloat(m[1]) / 60 : 0) + (sec ? parseFloat(sec[1]) / 3600 : 0);
    return sign * absDeg;
  }

  function precessJ2000ToDate(ra2000Deg, dec2000Deg, jd) {
    const d2r = Math.PI / 180;
    const r2d = 180 / Math.PI;
    const T = (jd - 2451545.0) / 36525.0;

    const zetaSec = 2306.2181 * T + 0.30188 * T * T + 0.017998 * T * T * T;
    const zSec = 2306.2181 * T + 1.09468 * T * T + 0.018203 * T * T * T;
    const thetaSec = 2004.3109 * T - 0.42665 * T * T - 0.041833 * T * T * T;

    const zeta = (zetaSec / 3600) * d2r;
    const z = (zSec / 3600) * d2r;
    const theta = (thetaSec / 3600) * d2r;

    const ra0 = ra2000Deg * d2r;
    const dec0 = dec2000Deg * d2r;

    const A = Math.cos(dec0) * Math.sin(ra0 + zeta);
    const B = Math.cos(theta) * Math.cos(dec0) * Math.cos(ra0 + zeta) - Math.sin(theta) * Math.sin(dec0);
    const C = Math.sin(theta) * Math.cos(dec0) * Math.cos(ra0 + zeta) + Math.cos(theta) * Math.sin(dec0);

    const raNowDeg = (((Math.atan2(A, B) + z) * r2d) % 360 + 360) % 360;
    const decNowDeg = Math.asin(Math.max(-1, Math.min(1, C))) * r2d;

    return { raNowDeg, decNowDeg };
  }

  function atmosphericRefractionDeg(trueAltDeg) {
    if (trueAltDeg < -2.0) return 0;
    const h = Math.max(-1.0, trueAltDeg);
    const rArcmin = 1.02 / Math.tan(((h + 10.3 / (h + 5.11)) * Math.PI) / 180);
    return Math.max(0, rArcmin / 60);
  }

  function computeAltAz(ra2000Deg, dec2000Deg, latDeg, lonDeg, dateObj, includeRefraction = true) {
    const d2r = Math.PI / 180;
    const r2d = 180 / Math.PI;

    const jd = dateObj.getTime() / 86400000 + 2440587.5;
    const d = jd - 2451545.0;
    const T = d / 36525.0;

    const { raNowDeg, decNowDeg } = precessJ2000ToDate(ra2000Deg, dec2000Deg, jd);

    const gmst = (((280.46061837 + 360.98564736629 * d + 0.000387933 * T * T - (T * T * T) / 38710000) % 360) + 360) % 360;
    const omega = (125.04 - 1934.136 * T) * d2r;
    const L = (280.47 + 36000.77 * T) * d2r;
    const deltaPsiDeg = (-17.20 * Math.sin(omega) - 1.32 * Math.sin(2 * L)) / 3600;
    const eps0Deg = 23.439291 - 0.0130042 * T;
    const eqEqDeg = deltaPsiDeg * Math.cos(eps0Deg * d2r);

    const gast = (((gmst + eqEqDeg) % 360) + 360) % 360;
    const lstDeg = (((gast + lonDeg) % 360) + 360) % 360;

    const haDeg = ((lstDeg - raNowDeg + 540) % 360) - 180;
    const lat = latDeg * d2r;
    const dec = decNowDeg * d2r;
    const ha = haDeg * d2r;

    const sinAlt = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha);
    const trueAltRad = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
    const trueAltDeg = trueAltRad * r2d;

    const cosAzNum = Math.sin(dec) - Math.sin(trueAltRad) * Math.sin(lat);
    const cosAzDen = Math.cos(trueAltRad) * Math.cos(lat);
    let azDeg = 0;
    if (Math.abs(cosAzDen) > 1e-9) {
      const cosAz = Math.max(-1, Math.min(1, cosAzNum / cosAzDen));
      azDeg = Math.acos(cosAz) * r2d;
      if (Math.sin(ha) > 0) azDeg = 360 - azDeg;
    }

    const refr = includeRefraction ? atmosphericRefractionDeg(trueAltDeg) : 0;

    return {
      trueAltDeg,
      altDeg: trueAltDeg + refr,
      azDeg: ((azDeg % 360) + 360) % 360
    };
  }

  function getSuggestedMinAltInfo(monthKey, target) {
    const existingList = monthlyData?.months?.[monthKey] || [];
    const existing = existingList.find((e) => e.target_id === target.id);
    if (existing?.suggested_min_altitude) {
      const m = /(\d+(?:\.\d+)?)/.exec(String(existing.suggested_min_altitude));
      return {
        deg: m ? parseFloat(m[1]) : (target.base_min_altitude_deg || 25),
        label: existing.suggested_min_altitude
      };
    }

    const base = typeof target.base_min_altitude_deg === "number"
      ? target.base_min_altitude_deg
      : ((target.spectral_profile || "").toLowerCase().includes("broadband") ? 30 : 25);

    const winterMonths = new Set(["december", "january", "february"]);
    const monsoonMonths = new Set(["june", "july", "august", "september"]);
    if (winterMonths.has(monthKey)) {
      const deg = base + 3;
      return { deg, label: `${deg}° (Winter haze/mist buffer (+3°))` };
    }
    if (monsoonMonths.has(monthKey)) {
      const deg = base + 3;
      return { deg, label: `${deg}° (Monsoon humidity/haze buffer (+3°))` };
    }
    return { deg: base, label: `${base}° (Standard Bortle 7.7 floor)` };
  }

  function getMinAltDeg(entry, target) {
    const m = /(\d+(?:\.\d+)?)/.exec(String(entry?.suggested_min_altitude || ""));
    if (m) return parseFloat(m[1]);
    if (typeof target?.base_min_altitude_deg === "number") return target.base_min_altitude_deg;
    return 25;
  }

  function formatAzimuth(azDeg) {
    const dirs = [
      "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
      "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"
    ];
    const cardinal = dirs[Math.round(azDeg / 22.5) % 16];
    return `${azDeg.toFixed(1)}° (${cardinal})`;
  }

  function formatTimeIST(dateObj) {
    if (!dateObj) return "—";
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: observer.timezone || "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).format(dateObj);
  }

  function formatTime12hIST(dateObj) {
    if (!dateObj) return "—";
    return new Intl.DateTimeFormat("en-US", {
      timeZone: observer.timezone || "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true
    }).format(dateObj);
  }

  function getScheduleCacheKey(year) {
    return `${year}|${observer.latitude_deg}|${observer.longitude_deg}|${observer.night_start}|${observer.night_end}`;
  }

  function getScheduleForYear(year) {
    const cacheKey = getScheduleCacheKey(year);
    if (computedScheduleCache.has(cacheKey)) {
      return computedScheduleCache.get(cacheKey);
    }

    const minQualifyingHours = monthlyData?.schedule_metadata?.min_qualifying_hours || 3.0;
    const primeThresholdHours = monthlyData?.schedule_metadata?.prime_target_threshold_hours || 6.0;
    const latDeg = observer.latitude_deg;
    const lonDeg = observer.longitude_deg;
    const { startOffsetHours, endOffsetHours } = getNightWindowOffsetsFromNoonIst();
    const yearMonths = {};

    MONTH_ORDER.forEach((m) => {
      const noonIstUtcMs = Date.UTC(year, m.index, 1, 6, 30, 0);
      const winStartMs = noonIstUtcMs + startOffsetHours * 3600 * 1000;
      const winEndMs = noonIstUtcMs + endOffsetHours * 3600 * 1000;
      const stepMs = 2 * 60 * 1000;
      const steps = Math.max(1, Math.round((winEndMs - winStartMs) / stepMs));

      const qualifying = [];

      masterList.forEach((target) => {
        const raDeg = getRaDeg(target);
        const decDeg = getDecDeg(target);
        const minAltInfo = getSuggestedMinAltInfo(m.key, target);
        const minAltDeg = minAltInfo.deg;

        let usableSteps = 0;
        let firstAboveMs = null;
        let lastAboveMs = null;
        let peakAlt = -90;
        let peakMs = winStartMs;

        for (let i = 0; i <= steps; i++) {
          const tMs = winStartMs + i * stepMs;
          const { altDeg } = computeAltAz(raDeg, decDeg, latDeg, lonDeg, new Date(tMs), true);

          if (altDeg > peakAlt) {
            peakAlt = altDeg;
            peakMs = tMs;
          }

          if (altDeg >= minAltDeg) {
            if (i < steps) usableSteps++;
            if (firstAboveMs === null) firstAboveMs = tMs;
            lastAboveMs = tMs;
          }
        }

        const usableHours = Number(((usableSteps * 2) / 60).toFixed(2));
        if (usableHours >= minQualifyingHours && firstAboveMs !== null && lastAboveMs !== null) {
          qualifying.push({
            target_id: target.id,
            catalog_id: target.catalog_id,
            name: target.name,
            usable_hours: usableHours,
            is_prime_target: usableHours >= primeThresholdHours,
            imaging_window_ist: `${formatTime12hIST(new Date(firstAboveMs))} – ${formatTime12hIST(new Date(lastAboveMs))}`,
            peak_altitude_in_window_deg: Number(peakAlt.toFixed(1)),
            peak_time_ist: formatTime12hIST(new Date(peakMs)),
            suggested_min_altitude: minAltInfo.label,
            _difficulty: target.difficulty || 3,
            _visibility: target.visibility_rating || 5,
            _mag: parseFloat(String(target.magnitude)) || 10
          });
        }
      });

      qualifying.sort((a, b) => {
        if (Math.abs(b.usable_hours - a.usable_hours) > 0.01) {
          return b.usable_hours - a.usable_hours;
        }
        if (Math.abs(b.peak_altitude_in_window_deg - a.peak_altitude_in_window_deg) > 0.1) {
          return b.peak_altitude_in_window_deg - a.peak_altitude_in_window_deg;
        }
        if (a._difficulty !== b._difficulty) {
          return a._difficulty - b._difficulty;
        }
        return a._mag - b._mag;
      });

      qualifying.forEach((item, idx) => {
        item.rank = idx + 1;
        delete item._mag;
      });

      yearMonths[m.key] = qualifying;
    });

    computedScheduleCache.set(cacheKey, yearMonths);
    return yearMonths;
  }

  function computeDailyMonthSchedule(target, entry, year, monthIndex, day) {
    const monthKey = MONTH_ORDER[monthIndex].key;
    const raDeg = getRaDeg(target);
    const decDeg = getDecDeg(target);
    const minAltDeg = entry
      ? getMinAltDeg(entry, target)
      : getSuggestedMinAltInfo(monthKey, target).deg;
    const latDeg = observer.latitude_deg;
    const lonDeg = observer.longitude_deg;
    const { startOffsetHours, endOffsetHours } = getNightWindowOffsetsFromNoonIst();

    const noonIstUtcMs = Date.UTC(year, monthIndex, day, 6, 30, 0);
    const stepMs = 30 * 1000;
    const totalSteps = (24 * 3600) / 30;

    const winStartMs = noonIstUtcMs + startOffsetHours * 3600 * 1000;
    const winEndMs = noonIstUtcMs + endOffsetHours * 3600 * 1000;

    let riseMs = null;
    let riseAzDeg = null;
    let setMs = null;
    let prevTrueAlt = null;
    let prevAz = null;
    let peakAltInNight = -90;
    let peakTimeInNightMs = null;
    let maxAlt24h = -90;
    let idealStartMs = null;
    let idealEndMs = null;
    let usableSteps = 0;

    for (let i = 0; i <= totalSteps; i++) {
      const tMs = noonIstUtcMs + i * stepMs;
      const { trueAltDeg, altDeg, azDeg } = computeAltAz(raDeg, decDeg, latDeg, lonDeg, new Date(tMs), true);

      if (altDeg > maxAlt24h) maxAlt24h = altDeg;

      if (prevTrueAlt !== null) {
        if (prevTrueAlt < HORIZON_REFRACTION_DEG && trueAltDeg >= HORIZON_REFRACTION_DEG && riseMs === null) {
          const frac = (HORIZON_REFRACTION_DEG - prevTrueAlt) / (trueAltDeg - prevTrueAlt || 1);
          riseMs = tMs - stepMs + frac * stepMs;
          riseAzDeg = prevAz + frac * (((azDeg - prevAz + 540) % 360) - 180);
          riseAzDeg = ((riseAzDeg % 360) + 360) % 360;
        }
        if (prevTrueAlt >= HORIZON_REFRACTION_DEG && trueAltDeg < HORIZON_REFRACTION_DEG && setMs === null) {
          const frac = (HORIZON_REFRACTION_DEG - prevTrueAlt) / (trueAltDeg - prevTrueAlt || 1);
          setMs = tMs - stepMs + frac * stepMs;
        }
      }
      prevTrueAlt = trueAltDeg;
      prevAz = azDeg;

      if (tMs >= winStartMs && tMs <= winEndMs) {
        if (altDeg > peakAltInNight) {
          peakAltInNight = altDeg;
          peakTimeInNightMs = tMs;
        }
        if (altDeg >= minAltDeg) {
          if (i < totalSteps) usableSteps++;
          if (idealStartMs === null) idealStartMs = tMs;
          idealEndMs = tMs;
        }
      }
    }

    const monthShort = MONTH_ORDER[monthIndex].label.slice(0, 3);
    const dateLabel = `${String(day).padStart(2, "0")} ${monthShort} ${year}`;

    let riseTimeStr = "—";
    let riseAzStr = "—";
    let setTimeStr = "—";
    if (riseMs !== null) {
      riseTimeStr = formatTimeIST(new Date(riseMs));
      riseAzStr = formatAzimuth(riseAzDeg);
      setTimeStr = setMs !== null ? formatTimeIST(new Date(setMs)) : "—";
    } else if (maxAlt24h > 0) {
      riseTimeStr = "Circumpolar";
      setTimeStr = "Circumpolar";
    } else {
      riseTimeStr = "Never rises";
      setTimeStr = "Never rises";
    }

    const displayAlt = peakAltInNight > -90 ? Math.max(0, peakAltInNight) : Math.max(0, maxAlt24h);
    const usableHours = Number(((usableSteps * 30) / 3600).toFixed(2));
    const windowStr = idealStartMs !== null && idealEndMs !== null
      ? `${formatTime12hIST(new Date(idealStartMs))} – ${formatTime12hIST(new Date(idealEndMs))}`
      : "No window in night slot";

    return {
      dateLabel,
      riseTime: riseTimeStr,
      riseAz: riseAzStr,
      setTime: setTimeStr,
      alt: `${displayAlt.toFixed(1)}°`,
      peakAltNum: Number(displayAlt.toFixed(1)),
      peakTimeStr: peakTimeInNightMs !== null ? formatTime12hIST(new Date(peakTimeInNightMs)) : "—",
      usableHours,
      idealStartMs,
      idealEndMs,
      idealStart: idealStartMs !== null ? formatTimeIST(new Date(idealStartMs)) : "No window",
      idealEnd: idealEndMs !== null ? formatTimeIST(new Date(idealEndMs)) : "No window",
      windowStr,
      minAltDeg,
      hasWindow: idealStartMs !== null
    };
  }

  // --- Live 1-Second Ticker ---
  function startLiveTicker() {
    if (liveTickerId) clearInterval(liveTickerId);
    liveTickerId = setInterval(updateAllExpandedLiveTelemetry, 1000);
  }

  function updateAllExpandedLiveTelemetry() {
    if (expandedTargets.size === 0) return;
    const currentNow = new Date();
    const timeStr = currentNow.toLocaleTimeString("en-GB", {
      timeZone: observer.timezone || "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    });

    expandedTargets.forEach(({ target, entry, dayInfo }, rowId) => {
      const box = document.getElementById(`live-${rowId}`);
      if (!box) return;
      const raDeg = getRaDeg(target);
      const decDeg = getDecDeg(target);
      const minAlt = entry
        ? getMinAltDeg(entry, target)
        : (dayInfo?.minAltDeg ?? getSuggestedMinAltInfo(MONTH_ORDER[dayPickerState.monthIndex].key, target).deg);

      const { altDeg, azDeg } = computeAltAz(
        raDeg,
        decDeg,
        observer.latitude_deg,
        observer.longitude_deg,
        currentNow,
        true
      );

      const sign = altDeg >= 0 ? "+" : "";
      let badgeClass = "below";
      let badgeText = "Below Horizon";
      if (altDeg >= minAlt) {
        badgeClass = "above";
        badgeText = `Above Min Alt (${minAlt}°)`;
      } else if (altDeg > 0) {
        badgeClass = "below";
        badgeText = `Low (< ${minAlt}°)`;
      }

      box.innerHTML = `
        <div class="live-telemetry-readings">
          <span class="live-metric"><span class="live-dot"></span><strong>Live Alt:</strong> ${sign}${altDeg.toFixed(2)}°</span>
          <span class="live-metric"><strong>Live Az:</strong> ${formatAzimuth(azDeg)}</span>
          <span class="live-status-pill ${badgeClass}">${badgeText}</span>
        </div>
        <span class="live-clock">Live IST: ${timeStr}</span>
      `;
    });
  }

  // --- Filters & Sorting ---
  function matchesTargetType(target, typeMode) {
    if (typeMode === "all") return true;
    const t = (target.object_type || "").toLowerCase();
    if (typeMode === "galaxy") return t.includes("galaxy");
    if (typeMode === "emission") return t.includes("emission");
    if (typeMode === "planetary") return t.includes("planetary");
    if (typeMode === "reflection") return t.includes("reflection") || t.includes("dark nebula");
    if (typeMode === "snr") return t.includes("supernova");
    if (typeMode === "open_cluster") return t.includes("open cluster");
    if (typeMode === "globular_cluster") return t.includes("globular");
    if (typeMode === "other") {
      return t.includes("star cloud") || t.includes("asterism") || t.includes("double star");
    }
    return true;
  }

  function matchesFilter(entry, target, filterMode, dayInfo = null) {
    if (filterMode === "all") return true;
    if (filterMode === "prime") {
      if (entry) return entry.is_prime_target === true;
      return (dayInfo?.usableHours || 0) >= (monthlyData?.schedule_metadata?.prime_target_threshold_hours || 6.0);
    }
    if (filterMode === "narrowband") return (target.spectral_profile || "").toLowerCase().includes("narrowband");
    if (filterMode === "broadband") return (target.spectral_profile || "").toLowerCase().includes("broadband");
    if (filterMode === "main_single") return target.framing_mode === "150/750 Single";
    if (filterMode === "mosaic") return (target.framing_mode || "").toLowerCase().includes("mosaic");
    if (filterMode === "sv165") return target.framing_mode === "SV165 Widefield";
    return true;
  }

  function sortMonthEntries(entries, sortMode) {
    const copy = entries.slice();
    if (sortMode === "peak_alt") {
      copy.sort((a, b) => b.peak_altitude_in_window_deg - a.peak_altitude_in_window_deg || a.rank - b.rank);
    } else if (sortMode === "visibility_high") {
      copy.sort((a, b) => (b._visibility || 0) - (a._visibility || 0) || a.rank - b.rank);
    } else if (sortMode === "difficulty_easy") {
      copy.sort((a, b) => (a._difficulty || 5) - (b._difficulty || 5) || a.rank - b.rank);
    } else {
      copy.sort((a, b) => a.rank - b.rank);
    }
    return copy;
  }

  function buildSearchHaystack(entry, target, dayInfo = null) {
    return [
      selectedYear,
      dayPickerState.year,
      entry?.rank,
      entry?.name || target.name,
      (entry?.usable_hours ?? dayInfo?.usableHours ?? "") + "h",
      entry?.imaging_window_ist || dayInfo?.windowStr || "",
      entry?.suggested_min_altitude || "",
      entry?.is_prime_target ? "prime" : "",
      target.id,
      target.catalog_id,
      ...(target.catalog_numbers || []),
      target.constellation,
      target.object_type,
      target.subtype,
      target.coordinates?.ra,
      target.coordinates?.dec,
      target.magnitude,
      target.fov_from_earth?.angular_size_deg,
      target.spectral_profile,
      ...(target.emitted_elements || []),
      target.filter_type,
      target.recommended_rig,
      target.framing_mode,
      target.azimuth_at_rising,
      target.peak_transit_month,
      "difficulty " + target.difficulty,
      "visibility " + target.visibility_rating
    ]
      .join(" ")
      .toLowerCase();
  }

  // --- View Switcher ---
  function setActiveView(viewName) {
    activeView = viewName === "day" ? "day" : "calendar";
    expandedTargets.clear();

    const isDay = activeView === "day";
    calendarViewTab.classList.toggle("active", !isDay);
    calendarViewTab.setAttribute("aria-selected", String(!isDay));
    dayViewTab.classList.toggle("active", isDay);
    dayViewTab.setAttribute("aria-selected", String(isDay));

    calendarViewPanel.classList.toggle("active", !isDay);
    calendarViewPanel.setAttribute("aria-hidden", String(isDay));
    dayViewPanel.classList.toggle("active", isDay);
    dayViewPanel.setAttribute("aria-hidden", String(!isDay));

    renderActiveView();
  }

  function renderActiveView() {
    if (activeView === "day") {
      renderDayView();
    } else {
      renderCalendarView();
    }
  }

  // --- Calendar View (Month-Wise) ---
  function renderCalendarView() {
    if (!monthlyData || masterList.length === 0) return;
    expandedTargets.clear();

    const yearMonths = getScheduleForYear(selectedYear);
    const query = searchInput.value.trim().toLowerCase();
    const typeMode = typeFilterSelect.value;
    const filterMode = filterSelect.value;
    const isFiltering = query.length > 0 || typeMode !== "all" || filterMode !== "all";

    clearSearchBtn.classList.toggle("visible", query.length > 0);

    let totalMatchingEntries = 0;
    const uniqueMatchedTargets = new Set();
    let html = "";

    MONTH_ORDER.forEach((m) => {
      const rawEntries = yearMonths[m.key] || [];
      const sortMode = monthSortModes.get(m.key) || "rank";
      const sortedEntries = sortMonthEntries(rawEntries, sortMode);

      const filtered = sortedEntries.filter((entry) => {
        const target = masterMap.get(entry.target_id);
        if (!target) return false;
        if (!matchesTargetType(target, typeMode)) return false;
        if (!matchesFilter(entry, target, filterMode)) return false;
        if (!query) return true;
        return buildSearchHaystack(entry, target).includes(query);
      });

      if (isFiltering && filtered.length === 0) {
        return;
      }

      totalMatchingEntries += filtered.length;
      filtered.forEach((e) => uniqueMatchedTargets.add(e.target_id));

      const isCurrent = m.index === currentMonthIndex;
      const shouldOpen = isFiltering ? true : isCurrent;
      const primeCount = filtered.filter((e) => e.is_prime_target).length;

      html += `
        <section class="month-card ${isCurrent ? "current-month" : ""} ${shouldOpen ? "open" : ""}" id="month-${m.key}">
          <button type="button" class="month-header" aria-expanded="${shouldOpen}">
            <div class="month-title-wrap">
              <span class="month-name">${m.label} ${selectedYear}</span>
              ${isCurrent ? '<span class="badge-current">Current Month</span>' : ""}
            </div>
            <div class="month-meta">
              <span>${filtered.length} targets (${primeCount} prime &ge;6h)</span>
              <span class="chevron">&#9662;</span>
            </div>
          </button>
          <div class="month-body">
            <div class="month-toolbar">
              <span>Anchored to 01 ${m.label.slice(0, 3)} ${selectedYear} &bull; ${observer.night_start}–${observer.night_end} IST</span>
              <label>
                Sort:
                <select class="month-sort-select" data-action="sort-month" data-month-key="${m.key}">
                  <option value="rank" ${sortMode === "rank" ? "selected" : ""}>Best Window (Rank)</option>
                  <option value="peak_alt" ${sortMode === "peak_alt" ? "selected" : ""}>Highest Peak Alt</option>
                  <option value="visibility_high" ${sortMode === "visibility_high" ? "selected" : ""}>Visibility (10 &rarr; 1)</option>
                  <option value="difficulty_easy" ${sortMode === "difficulty_easy" ? "selected" : ""}>Rig Difficulty (1 &rarr; 5)</option>
                </select>
              </label>
            </div>
            <table class="target-table">
              <thead>
                <tr>
                  <th class="col-rank">Rank</th>
                  <th class="col-main">Target &bull; Catalogue &bull; Coordinates (J2000)</th>
                  <th class="col-window">Usable Window (1st)</th>
                  <th class="col-toggle"></th>
                </tr>
              </thead>
              <tbody>
                ${filtered.map((entry) => renderTargetRow(m, entry, masterMap.get(entry.target_id))).join("")}
              </tbody>
            </table>
          </div>
        </section>
      `;
    });

    if (!html) {
      monthsContainer.innerHTML = `
        <div class="empty-state">
          <h3 style="margin-bottom:0.4rem;">No matching targets found</h3>
          <p>Try clearing your search term or resetting the object type / framing filters.</p>
        </div>
      `;
    } else {
      monthsContainer.innerHTML = html;
      attachAccordionListeners();
    }

    statusSummary.textContent = `${observer.city} (${selectedYear}): ${totalMatchingEntries} monthly slots across ${uniqueMatchedTargets.size} unique DSOs (≥ 3.0h usable window)`;
  }

  // --- Day View (Exact Date Planner) ---
  function getDayTargetList() {
    const { year, monthIndex, day, scope, sortMode } = dayPickerState;
    const monthObj = MONTH_ORDER[monthIndex];
    const yearMonths = getScheduleForYear(year);
    const monthEntries = yearMonths?.[monthObj.key] || [];
    const monthEntryMap = new Map(monthEntries.map((e) => [e.target_id, e]));
    const minQualifyingHours = monthlyData?.schedule_metadata?.min_qualifying_hours || 3.0;
    const primeThresholdHours = monthlyData?.schedule_metadata?.prime_target_threshold_hours || 6.0;

    const query = searchInput.value.trim().toLowerCase();
    const typeMode = typeFilterSelect.value;
    const filterMode = filterSelect.value;
    clearSearchBtn.classList.toggle("visible", query.length > 0);

    const rows = [];
    masterList.forEach((target) => {
      const monthEntry = monthEntryMap.get(target.id) || null;
      const dayInfo = computeDailyMonthSchedule(target, monthEntry, year, monthIndex, day);

      if (scope === "qualifying") {
        if (dayInfo.usableHours < minQualifyingHours || !dayInfo.hasWindow) return;
      } else if (scope === "all_visible") {
        if (dayInfo.riseTime === "Never rises" && dayInfo.peakAltNum <= 0) return;
      }

      if (!matchesTargetType(target, typeMode)) return;
      if (!matchesFilter(monthEntry, target, filterMode, dayInfo)) return;
      if (query && !buildSearchHaystack(monthEntry, target, dayInfo).includes(query)) return;

      rows.push({
        target,
        monthEntry,
        dayInfo,
        isPrime: dayInfo.usableHours >= primeThresholdHours
      });
    });

    rows.sort((a, b) => {
      if (sortMode === "peak_alt") {
        return b.dayInfo.peakAltNum - a.dayInfo.peakAltNum || b.dayInfo.usableHours - a.dayInfo.usableHours;
      }
      if (sortMode === "ideal_start") {
        const aStart = a.dayInfo.idealStartMs ?? Number.MAX_SAFE_INTEGER;
        const bStart = b.dayInfo.idealStartMs ?? Number.MAX_SAFE_INTEGER;
        return aStart - bStart || b.dayInfo.usableHours - a.dayInfo.usableHours;
      }
      if (sortMode === "visibility_high") {
        return (b.target.visibility_rating || 0) - (a.target.visibility_rating || 0) || b.dayInfo.usableHours - a.dayInfo.usableHours;
      }
      if (sortMode === "difficulty_easy") {
        return (a.target.difficulty || 5) - (b.target.difficulty || 5) || b.dayInfo.usableHours - a.dayInfo.usableHours;
      }
      // Default: longest usable hours in night window, then highest peak altitude
      if (Math.abs(b.dayInfo.usableHours - a.dayInfo.usableHours) > 0.01) {
        return b.dayInfo.usableHours - a.dayInfo.usableHours;
      }
      return b.dayInfo.peakAltNum - a.dayInfo.peakAltNum;
    });

    rows.forEach((r, idx) => {
      r.dayRank = idx + 1;
    });

    return rows;
  }

  function renderDayView() {
    if (!monthlyData || masterList.length === 0) return;
    expandedTargets.clear();

    const { year, monthIndex, day, sortMode } = dayPickerState;
    const monthObj = MONTH_ORDER[monthIndex];
    const dateObj = new Date(year, monthIndex, day);
    const weekdayName = dateObj.toLocaleDateString("en-US", { weekday: "long" });
    const formattedFullDate = `${String(day).padStart(2, "0")} ${monthObj.label} ${year} (${weekdayName})`;

    const dayRows = getDayTargetList();
    const primeCount = dayRows.filter((r) => r.isPrime).length;

    let bodyContentHtml = "";
    if (dayRows.length === 0) {
      bodyContentHtml = `
        <div class="empty-state" style="margin:1rem;">
          <h3 style="margin-bottom:0.4rem;">No targets match for ${escapeHtml(formattedFullDate)}</h3>
          <p>Try switching Target Scope to <strong>All Rising / Above Min Alt</strong> or <strong>All 200 Catalog Objects</strong>, or clear your search/type filters.</p>
        </div>
      `;
    } else {
      bodyContentHtml = `
        <table class="target-table">
          <thead>
            <tr>
              <th class="col-rank">#</th>
              <th class="col-main">Target &bull; Rise / Set / Ideal Photo Window (${escapeHtml(formattedFullDate)})</th>
              <th class="col-window">Usable Night</th>
              <th class="col-toggle"></th>
            </tr>
          </thead>
          <tbody>
            ${dayRows.map((item) => renderDayTargetRow(monthObj, item)).join("")}
          </tbody>
        </table>
      `;
    }

    dayResultsContainer.innerHTML = `
      <div class="day-results-card">
        <div class="day-results-banner">
          <div>
            <div class="day-results-title">${escapeHtml(formattedFullDate)} &bull; ${escapeHtml(observer.city)}</div>
            <div class="day-results-meta">
              ${dayRows.length} objects listed (${primeCount} prime &ge;6h) &bull; Night Window: ${escapeHtml(observer.night_start)}–${escapeHtml(observer.night_end)} IST
            </div>
          </div>
          <label class="day-sort-wrap">
            Sort Day List:
            <select id="daySortSelect" class="month-sort-select">
              <option value="window" ${sortMode === "window" ? "selected" : ""}>Usable Night Duration</option>
              <option value="peak_alt" ${sortMode === "peak_alt" ? "selected" : ""}>Highest Peak Alt</option>
              <option value="ideal_start" ${sortMode === "ideal_start" ? "selected" : ""}>Earliest Ideal Photo Start</option>
              <option value="visibility_high" ${sortMode === "visibility_high" ? "selected" : ""}>Visibility (10 &rarr; 1)</option>
              <option value="difficulty_easy" ${sortMode === "difficulty_easy" ? "selected" : ""}>Rig Difficulty (1 &rarr; 5)</option>
            </select>
          </label>
        </div>
        ${bodyContentHtml}
      </div>
    `;

    attachDayViewListeners();
    statusSummary.textContent = `Day View (${formattedFullDate}): ${dayRows.length} DSOs shown for ${observer.city} (${observer.night_start}–${observer.night_end} IST)`;
  }

  function renderDayTargetRow(monthObj, item) {
    const { target, monthEntry, dayInfo, isPrime, dayRank } = item;
    const rowId = `day-${dayPickerState.year}-${monthObj.key}-${dayPickerState.day}-${target.id}`;
    const cats = (target.catalog_numbers || []).join(", ");
    const coords = `${target.coordinates.ra}, ${target.coordinates.dec}`;

    return `
      <tr class="target-row" data-row-id="${rowId}" data-month-key="${monthObj.key}" data-target-id="${target.id}" data-mode="day">
        <td>
          <span class="rank-badge ${isPrime ? "prime" : ""}">#${dayRank}</span>
        </td>
        <td>
          <div class="target-title-line">
            <span class="target-name">${escapeHtml(target.name)}</span>
            ${isPrime ? '<span class="prime-tag">Prime &ge;6h</span>' : ""}
          </div>
          <div class="target-subtitles">
            <span class="sub-cat">${escapeHtml(cats)}</span>
            <span class="sub-coords">${escapeHtml(coords)}</span>
            <span>Rise: <strong>${escapeHtml(dayInfo.riseTime)}</strong> (${escapeHtml(dayInfo.riseAz)})</span>
            <span>Set: <strong>${escapeHtml(dayInfo.setTime)}</strong></span>
            <span>Peak Alt: <strong>${escapeHtml(dayInfo.alt)}</strong></span>
          </div>
          <div class="target-subtitles">
            <span>Ideal Photo Window: <strong>${escapeHtml(dayInfo.idealStart)} &rarr; ${escapeHtml(dayInfo.idealEnd)}</strong> (Min Alt ${dayInfo.minAltDeg}°)</span>
          </div>
        </td>
        <td class="col-window">
          <div class="window-pill">${dayInfo.usableHours.toFixed(1)} hrs</div>
          <div class="window-sub">${escapeHtml(dayInfo.windowStr)}</div>
        </td>
        <td class="col-toggle">
          <span class="row-chevron">&#9654;</span>
        </td>
      </tr>
      <tr class="detail-row" id="detail-${rowId}">
        <td colspan="4">
          <div class="live-telemetry-bar" id="live-${rowId}">
            <span class="live-metric"><span class="live-dot"></span>Calculating live Alt/Az...</span>
          </div>

          <div class="day-ephemeris-strip">
            <div class="day-eph-cell">
              <span class="day-eph-label">Selected Date: </span>
              <span class="day-eph-val">${escapeHtml(dayInfo.dateLabel)}</span>
            </div>
            <div class="day-eph-cell">
              <span class="day-eph-label">Rise Time (IST): </span>
              <span class="day-eph-val">${escapeHtml(dayInfo.riseTime)}</span>
            </div>
            <div class="day-eph-cell">
              <span class="day-eph-label">Rise Azimuth: </span>
              <span class="day-eph-val">${escapeHtml(dayInfo.riseAz)}</span>
            </div>
            <div class="day-eph-cell">
              <span class="day-eph-label">Set Time (IST): </span>
              <span class="day-eph-val">${escapeHtml(dayInfo.setTime)}</span>
            </div>
            <div class="day-eph-cell">
              <span class="day-eph-label">Night Peak Alt: </span>
              <span class="day-eph-val">${escapeHtml(dayInfo.alt)} (at ${escapeHtml(dayInfo.peakTimeStr)})</span>
            </div>
            <div class="day-eph-cell">
              <span class="day-eph-label">Ideal Photo Start: </span>
              <span class="day-eph-val start-time">${escapeHtml(dayInfo.idealStart)}</span>
            </div>
            <div class="day-eph-cell">
              <span class="day-eph-label">Ideal Photo End: </span>
              <span class="day-eph-val end-time">${escapeHtml(dayInfo.idealEnd)}</span>
            </div>
          </div>

          ${renderIndividualFields(monthObj, monthEntry, target, dayInfo)}
        </td>
      </tr>
    `;
  }

  function buildMonthRowsData(monthObj, entry, target, year) {
    const daysInMonth = new Date(year, monthObj.index + 1, 0).getDate();
    const list = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const sched = computeDailyMonthSchedule(target, entry, year, monthObj.index, day);
      const isToday = year === currentYear && monthObj.index === currentMonthIndex && day === currentDay;
      list.push({ ...sched, isToday });
    }
    return list;
  }

  function renderMonthCalendarTable(rowId, monthObj, entry, target, year) {
    const minAltDeg = getMinAltDeg(entry, target);
    const rowsData = buildMonthRowsData(monthObj, entry, target, year);

    const rowsHtml = rowsData.map((r) => `
      <tr class="${r.isToday ? "today-row" : ""}">
        <td>${escapeHtml(r.dateLabel)}${r.isToday ? " (Today)" : ""}</td>
        <td>${escapeHtml(r.riseTime)}</td>
        <td>${escapeHtml(r.riseAz)}</td>
        <td>${escapeHtml(r.setTime)}</td>
        <td>${escapeHtml(r.alt)}</td>
        <td class="${r.hasWindow ? "" : "no-window-cell"}">${escapeHtml(r.idealStart)}</td>
        <td class="${r.hasWindow ? "" : "no-window-cell"}">${escapeHtml(r.idealEnd)}</td>
      </tr>
    `).join("");

    return `
      <div class="month-calendar-note">
        Daily schedule for <strong>${monthObj.label} ${year}</strong> (${escapeHtml(observer.city)}, ${observer.latitude_deg.toFixed(2)}°N, ${observer.longitude_deg.toFixed(2)}°E) &bull; Window <strong>${observer.night_start}–${observer.night_end} IST</strong> above <strong>${minAltDeg}°</strong> min altitude.
      </div>
      <div class="month-calendar-scroll">
        <table class="month-calendar-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Rise Time (IST)</th>
              <th>Rise Azimuth</th>
              <th>Set Time (IST)</th>
              <th>Alt (Night Peak)</th>
              <th>Ideal Photo Start</th>
              <th>Ideal Photo End</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    `;
  }

  function downloadMonthCsv(monthObj, entry, target, year) {
    const rowsData = buildMonthRowsData(monthObj, entry, target, year);
    const header = ["Date", "Rise Time (IST)", "Rise Azimuth", "Set Time (IST)", "Alt (Night Peak)", "Ideal Photo Start", "Ideal Photo End"];
    const lines = [header.join(",")];
    rowsData.forEach((r) => {
      const vals = [r.dateLabel, r.riseTime, r.riseAz, r.setTime, r.alt, r.idealStart, r.idealEnd]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`);
      lines.push(vals.join(","));
    });
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${target.catalog_id.replace(/[^a-zA-Z0-9_-]/g, "_")}_${monthObj.key}_${year}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function renderIndividualFields(monthObj, entry, target, dayInfo = null) {
    const elements = (target.emitted_elements || []).join(", ");
    const windowVal = entry
      ? `${entry.usable_hours.toFixed(2)} hrs (${entry.imaging_window_ist})`
      : `${(dayInfo?.usableHours ?? 0).toFixed(2)} hrs (${dayInfo?.windowStr || "—"})`;
    const peakAltVal = entry
      ? `${entry.peak_altitude_in_window_deg}°`
      : (dayInfo?.alt || "—");
    const peakTimeVal = entry
      ? entry.peak_time_ist
      : (dayInfo?.peakTimeStr || "—");
    const minAltVal = entry?.suggested_min_altitude
      || (dayInfo ? `${dayInfo.minAltDeg}° (${monthObj.label} threshold)` : `${target.base_min_altitude_deg || 25}°`);

    const fields = [
      { title: "Master ID", info: target.id },
      { title: "Object Type", info: target.object_type },
      { title: "Subtype", info: target.subtype || "—" },
      { title: "Constellation", info: target.constellation },
      { title: "Usable Window", info: windowVal },
      { title: "Peak Altitude in Window", info: peakAltVal },
      { title: "Peak Transit Time (IST)", info: peakTimeVal },
      { title: "Suggested Min Altitude", info: minAltVal },
      { title: "Recommended Rig", info: target.recommended_rig },
      { title: "Framing Mode", info: target.framing_mode || "—" },
      { title: "Filter Type", info: target.filter_type },
      { title: "Spectral Profile", info: target.spectral_profile || "—" },
      { title: "Emitted Elements", info: elements || "—" },
      { title: "FOV (Angular Size)", info: target.fov_from_earth?.angular_size_deg || "—" },
      { title: "Apparent Magnitude", info: String(target.magnitude) },
      { title: "Minimum Integration", info: target.min_integration },
      { title: "Ideal Integration", info: target.ideal_integration },
      { title: "Difficulty (Rig)", info: `${target.difficulty} / 5` },
      { title: "Visibility Rating (1–10)", info: `${target.visibility_rating} / 10 (1 = Low, 10 = High)` },
      { title: "Azimuth at Rising", info: target.azimuth_at_rising },
      { title: "Peak Transit Month", info: target.peak_transit_month }
    ];

    return `
      <div class="detail-list">
        ${fields
          .map(
            (f) => `
              <div class="detail-field">
                <span class="detail-title">${escapeHtml(f.title)}:</span>
                <span class="detail-info">${escapeHtml(f.info)}</span>
              </div>
            `
          )
          .join("")}
      </div>
    `;
  }

  function renderTargetRow(monthObj, entry, target) {
    const monthKey = monthObj.key;
    const rowId = `cal-${monthKey}-${target.id}`;
    const cats = (target.catalog_numbers || []).join(", ");
    const coords = `${target.coordinates.ra}, ${target.coordinates.dec}`;

    const startYear = Math.min(2025, currentYear - 1);
    const endYear = Math.max(2032, currentYear + 6);
    const yearOpts = [];
    for (let y = startYear; y <= endYear; y++) {
      yearOpts.push(`<option value="${y}" ${y === selectedYear ? "selected" : ""}>${y}</option>`);
    }

    return `
      <tr class="target-row" data-row-id="${rowId}" data-month-key="${monthKey}" data-target-id="${target.id}" data-mode="calendar">
        <td>
          <span class="rank-badge ${entry.is_prime_target ? "prime" : ""}">#${entry.rank}</span>
        </td>
        <td>
          <div class="target-title-line">
            <span class="target-name">${escapeHtml(target.name)}</span>
            ${entry.is_prime_target ? '<span class="prime-tag">Prime &ge;6h</span>' : ""}
          </div>
          <div class="target-subtitles">
            <span class="sub-cat">${escapeHtml(cats)}</span>
            <span class="sub-coords">${escapeHtml(coords)}</span>
          </div>
        </td>
        <td class="col-window">
          <div class="window-pill">${entry.usable_hours.toFixed(1)} hrs</div>
          <div class="window-sub">${escapeHtml(entry.imaging_window_ist)}</div>
        </td>
        <td class="col-toggle">
          <span class="row-chevron">&#9654;</span>
        </td>
      </tr>
      <tr class="detail-row" id="detail-${rowId}">
        <td colspan="4">
          <div class="live-telemetry-bar" id="live-${rowId}">
            <span class="live-metric"><span class="live-dot"></span>Calculating live Alt/Az...</span>
          </div>

          ${renderIndividualFields(monthObj, entry, target)}

          <div class="month-calendar-section">
            <div class="month-calendar-toolbar">
              <button
                type="button"
                class="btn month-cal-btn"
                data-action="toggle-month-calendar"
                data-row-id="${rowId}"
                data-month-key="${monthKey}"
                data-target-id="${target.id}"
                aria-expanded="false"
              >
                Show Full Month Calendar (${monthObj.label} ${selectedYear})
              </button>
              <div class="month-calendar-controls">
                <label for="year-${rowId}">Calendar Year:</label>
                <select
                  id="year-${rowId}"
                  class="year-mini-select"
                  data-action="change-calendar-year"
                  data-row-id="${rowId}"
                  data-month-key="${monthKey}"
                  data-target-id="${target.id}"
                >
                  ${yearOpts.join("")}
                </select>
                <button
                  type="button"
                  class="btn small"
                  data-action="export-month-csv"
                  data-row-id="${rowId}"
                  data-month-key="${monthKey}"
                  data-target-id="${target.id}"
                >
                  Export CSV
                </button>
              </div>
            </div>
            <div class="month-calendar-panel" id="cal-panel-${rowId}"></div>
          </div>
        </td>
      </tr>
    `;
  }

  function findEntryAndTarget(monthKey, targetId) {
    const yearMonths = getScheduleForYear(selectedYear);
    const entries = yearMonths?.[monthKey] || [];
    const entry = entries.find((e) => e.target_id === targetId) || null;
    const target = masterMap.get(targetId);
    const monthObj = MONTH_ORDER.find((m) => m.key === monthKey);
    return { entry, target, monthObj };
  }

  function attachAccordionListeners() {
    document.querySelectorAll(".month-header").forEach((btn) => {
      btn.addEventListener("click", () => {
        const card = btn.closest(".month-card");
        const isOpen = card.classList.toggle("open");
        btn.setAttribute("aria-expanded", isOpen);
      });
    });

    document.querySelectorAll('[data-action="sort-month"]').forEach((sel) => {
      sel.addEventListener("click", (e) => e.stopPropagation());
      sel.addEventListener("change", (e) => {
        e.stopPropagation();
        const mKey = sel.getAttribute("data-month-key");
        monthSortModes.set(mKey, sel.value);
        renderCalendarView();
        const card = document.getElementById(`month-${mKey}`);
        if (card) {
          card.classList.add("open");
          card.querySelector(".month-header")?.setAttribute("aria-expanded", "true");
        }
      });
    });

    document.querySelectorAll('#calendarViewPanel .target-row').forEach((row) => {
      row.addEventListener("click", () => {
        const rowId = row.getAttribute("data-row-id");
        const monthKey = row.getAttribute("data-month-key");
        const targetId = row.getAttribute("data-target-id");
        const detailRow = document.getElementById(`detail-${rowId}`);
        if (!detailRow) return;

        const isExpanded = row.classList.toggle("expanded");
        detailRow.classList.toggle("open", isExpanded);

        if (isExpanded) {
          const { entry, target } = findEntryAndTarget(monthKey, targetId);
          if (entry && target) {
            expandedTargets.set(rowId, { entry, target, dayInfo: null });
            updateAllExpandedLiveTelemetry();
          }
        } else {
          expandedTargets.delete(rowId);
        }
      });
    });

    document.querySelectorAll('[data-action="toggle-month-calendar"]').forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const rowId = btn.getAttribute("data-row-id");
        const monthKey = btn.getAttribute("data-month-key");
        const targetId = btn.getAttribute("data-target-id");
        const panel = document.getElementById(`cal-panel-${rowId}`);
        const yearSel = document.getElementById(`year-${rowId}`);
        if (!panel) return;

        const isOpen = panel.classList.toggle("open");
        btn.setAttribute("aria-expanded", isOpen);

        const { entry, target, monthObj } = findEntryAndTarget(monthKey, targetId);
        const calYear = yearSel ? parseInt(yearSel.value, 10) : selectedYear;
        btn.textContent = isOpen
          ? `Hide Full Month Calendar (${monthObj.label} ${calYear})`
          : `Show Full Month Calendar (${monthObj.label} ${calYear})`;

        if (isOpen && target && monthObj) {
          panel.innerHTML = renderMonthCalendarTable(rowId, monthObj, entry, target, calYear);
        }
      });
    });

    document.querySelectorAll('[data-action="change-calendar-year"]').forEach((sel) => {
      sel.addEventListener("click", (e) => e.stopPropagation());
      sel.addEventListener("change", (e) => {
        e.stopPropagation();
        const rowId = sel.getAttribute("data-row-id");
        const monthKey = sel.getAttribute("data-month-key");
        const targetId = sel.getAttribute("data-target-id");
        const panel = document.getElementById(`cal-panel-${rowId}`);
        const btn = document.querySelector(`[data-action="toggle-month-calendar"][data-row-id="${rowId}"]`);
        const calYear = parseInt(sel.value, 10);

        const { entry, target, monthObj } = findEntryAndTarget(monthKey, targetId);
        if (panel && target && monthObj) {
          panel.classList.add("open");
          if (btn) {
            btn.setAttribute("aria-expanded", "true");
            btn.textContent = `Hide Full Month Calendar (${monthObj.label} ${calYear})`;
          }
          panel.innerHTML = renderMonthCalendarTable(rowId, monthObj, entry, target, calYear);
        }
      });
    });

    document.querySelectorAll('[data-action="export-month-csv"]').forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const monthKey = btn.getAttribute("data-month-key");
        const targetId = btn.getAttribute("data-target-id");
        const rowId = btn.getAttribute("data-row-id");
        const yearSel = document.getElementById(`year-${rowId}`);
        const calYear = yearSel ? parseInt(yearSel.value, 10) : selectedYear;
        const { entry, target, monthObj } = findEntryAndTarget(monthKey, targetId);
        if (target && monthObj) {
          downloadMonthCsv(monthObj, entry, target, calYear);
        }
      });
    });
  }

  function attachDayViewListeners() {
    const daySortSelect = document.getElementById("daySortSelect");
    if (daySortSelect) {
      daySortSelect.addEventListener("change", () => {
        dayPickerState.sortMode = daySortSelect.value;
        renderDayView();
      });
    }

    document.querySelectorAll('#dayResultsContainer .target-row').forEach((row) => {
      row.addEventListener("click", () => {
        const rowId = row.getAttribute("data-row-id");
        const monthKey = row.getAttribute("data-month-key");
        const targetId = row.getAttribute("data-target-id");
        const detailRow = document.getElementById(`detail-${rowId}`);
        if (!detailRow) return;

        const isExpanded = row.classList.toggle("expanded");
        detailRow.classList.toggle("open", isExpanded);

        if (isExpanded) {
          const target = masterMap.get(targetId);
          const yearMonths = getScheduleForYear(dayPickerState.year);
          const entry = (yearMonths?.[monthKey] || []).find((e) => e.target_id === targetId) || null;
          if (target) {
            const dayInfo = computeDailyMonthSchedule(
              target,
              entry,
              dayPickerState.year,
              dayPickerState.monthIndex,
              dayPickerState.day
            );
            expandedTargets.set(rowId, { entry, target, dayInfo });
            updateAllExpandedLiveTelemetry();
          }
        } else {
          expandedTargets.delete(rowId);
        }
      });
    });
  }

  // View Tab Events
  calendarViewTab.addEventListener("click", () => setActiveView("calendar"));
  dayViewTab.addEventListener("click", () => setActiveView("day"));

  // Day Picker Events
  dayYearSelect.addEventListener("change", () => {
    dayPickerState.year = parseInt(dayYearSelect.value, 10) || currentYear;
    populateDayOfMonthOptions();
  });

  dayMonthSelect.addEventListener("change", () => {
    dayPickerState.monthIndex = parseInt(dayMonthSelect.value, 10) || 0;
    populateDayOfMonthOptions();
  });

  dayDateSelect.addEventListener("change", () => {
    dayPickerState.day = parseInt(dayDateSelect.value, 10) || 1;
  });

  dayScopeSelect.addEventListener("change", () => {
    dayPickerState.scope = dayScopeSelect.value;
  });

  getDayObjectsBtn.addEventListener("click", () => {
    dayPickerState.year = parseInt(dayYearSelect.value, 10) || currentYear;
    dayPickerState.monthIndex = parseInt(dayMonthSelect.value, 10) || 0;
    dayPickerState.day = parseInt(dayDateSelect.value, 10) || 1;
    dayPickerState.scope = dayScopeSelect.value;
    renderDayView();
  });

  daySetTodayBtn.addEventListener("click", () => {
    dayPickerState.year = currentYear;
    dayPickerState.monthIndex = currentMonthIndex;
    dayPickerState.day = currentDay;
    populateDayPickerControls();
    renderDayView();
  });

  daySetTomorrowBtn.addEventListener("click", () => {
    const tom = new Date(currentYear, currentMonthIndex, currentDay + 1);
    dayPickerState.year = tom.getFullYear();
    dayPickerState.monthIndex = tom.getMonth();
    dayPickerState.day = tom.getDate();
    populateDayPickerControls();
    renderDayView();
  });

  // Observer & Filter Events
  if (sitePresetSelect) {
    sitePresetSelect.addEventListener("change", () => {
      if (sitePresetSelect.value === "hyderabad") {
        latInput.value = "17.39";
        lonInput.value = "78.49";
        observer.city = "Hyderabad";
      } else {
        observer.city = "Custom Site";
      }
    });
  }

  if (applyObserverBtn) {
    applyObserverBtn.addEventListener("click", () => {
      const parsedLat = parseFloat(latInput.value);
      const parsedLon = parseFloat(lonInput.value);
      if (!Number.isNaN(parsedLat) && parsedLat >= -90 && parsedLat <= 90) {
        observer.latitude_deg = parsedLat;
      }
      if (!Number.isNaN(parsedLon) && parsedLon >= -180 && parsedLon <= 180) {
        observer.longitude_deg = parsedLon;
      }
      observer.night_start = nightStartInput.value || "19:30";
      observer.night_end = nightEndInput.value || "04:30";
      if (Math.abs(observer.latitude_deg - 17.39) < 0.01 && Math.abs(observer.longitude_deg - 78.49) < 0.01) {
        observer.city = "Hyderabad";
        sitePresetSelect.value = "hyderabad";
      } else {
        observer.city = "Custom Site";
        sitePresetSelect.value = "custom";
      }
      updateObserverHeaderText();
      renderActiveView();
      updateAllExpandedLiveTelemetry();
    });
  }

  searchInput.addEventListener("input", renderActiveView);
  typeFilterSelect.addEventListener("change", renderActiveView);
  filterSelect.addEventListener("change", renderActiveView);

  if (globalYearSelect) {
    globalYearSelect.addEventListener("change", () => {
      selectedYear = parseInt(globalYearSelect.value, 10) || currentYear;
      if (activeView === "calendar") {
        renderCalendarView();
      }
    });
  }

  clearSearchBtn.addEventListener("click", () => {
    searchInput.value = "";
    renderActiveView();
    searchInput.focus();
  });

  document.getElementById("expandAllBtn").addEventListener("click", () => {
    if (activeView !== "calendar") setActiveView("calendar");
    document.querySelectorAll(".month-card").forEach((card) => {
      card.classList.add("open");
      card.querySelector(".month-header")?.setAttribute("aria-expanded", "true");
    });
  });

  document.getElementById("collapseAllBtn").addEventListener("click", () => {
    if (activeView !== "calendar") setActiveView("calendar");
    document.querySelectorAll(".month-card").forEach((card) => {
      card.classList.remove("open");
      card.querySelector(".month-header")?.setAttribute("aria-expanded", "false");
    });
  });

  document.getElementById("jumpCurrentBtn").addEventListener("click", () => {
    if (activeView !== "calendar") setActiveView("calendar");
    const currentKey = MONTH_ORDER[currentMonthIndex].key;
    const card = document.getElementById(`month-${currentKey}`);
    if (card) {
      card.classList.add("open");
      card.querySelector(".month-header")?.setAttribute("aria-expanded", "true");
      card.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });

  init();
})();
