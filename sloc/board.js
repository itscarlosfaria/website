/* Browser stand-in for server.py. Keeps the board in this tab, saves it
   in localStorage, moves En route units, and looks up ZIP areas. */
(() => {
  const STORAGE_KEY = "sloc-board";
  const SPEED = 0.0013;
  const TICK_MS = 100;
  const SAVE_EVERY_MS = 1000;
  const LIGHTS_ON = new Set(["En route", "On scene", "Staging"]);
  const LIGHTS_SEED_SEC = {
    "engine-7": 6.5 * 60,
    "medic-3": 3.2 * 60,
    "chief-1": 11 * 60,
    "rescue-2": 18 * 60,
  };
  const ZIP_URL =
    "https://tigerweb.geo.census.gov/arcgis/rest/services/" +
    "TIGERweb/tigerWMS_Current/MapServer/2/query";

  const script = document.currentScript;
  const root = new URL(".", script && script.src ? script.src : window.location.href);
  const zipCache = new Map();

  let state = null;
  let startBoard = null;
  let tickTimer = null;
  let lastSave = 0;
  let dirty = false;

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function assetUrl(path) {
    return new URL(path, root).href;
  }

  function nowIso() {
    return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  }

  function remember(kind, unitId, unit, label) {
    const history = state.history || (state.history = []);
    history.unshift({
      at: nowIso(),
      kind,
      unitId,
      unit: unit.name || unitId,
      label: label || "",
    });
    history.splice(80);
  }

  function ensureLights() {
    const now = Date.now() / 1000;
    Object.entries(state.units || {}).forEach(([unitId, unit]) => {
      if (LIGHTS_ON.has(unit.status)) {
        if (typeof unit.lightsOnAt !== "number") {
          unit.lightsOnAt = now - (LIGHTS_SEED_SEC[unitId] || 0);
        }
      } else {
        unit.lightsOnAt = null;
      }
    });
  }

  function validBoard(data) {
    return Boolean(
      data &&
        Array.isArray(data.places) &&
        data.units &&
        typeof data.units === "object" &&
        Array.isArray(data.history)
    );
  }

  function readSaved() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      return validBoard(data) ? data : null;
    } catch (error) {
      return null;
    }
  }

  function save() {
    if (!state) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      lastSave = Date.now();
      dirty = false;
    } catch (error) {
      dirty = true;
    }
  }

  function saveSoon() {
    dirty = true;
    if (Date.now() - lastSave >= SAVE_EVERY_MS) save();
  }

  async function loadStartBoard() {
    const response = await fetch(assetUrl("data/state.json"), { cache: "no-store" });
    if (!response.ok) throw new Error("state");
    const data = await response.json();
    if (!validBoard(data)) throw new Error("state");
    return data;
  }

  function tick() {
    if (!state) return;
    let arrived = false;
    let moved = false;
    Object.entries(state.units).forEach(([unitId, unit]) => {
      const dest = unit.dest;
      if (!dest || unit.status !== "En route") return;
      const dlat = dest.lat - unit.lat;
      const dlng = dest.lng - unit.lng;
      const dist = Math.hypot(dlat, dlng);
      const step = SPEED * 0.1;
      if (dist <= step || dist < 0.00035) {
        const label = dest.label || unit.place;
        unit.lat = dest.lat;
        unit.lng = dest.lng;
        unit.status = "On scene";
        unit.place = label;
        unit.dest = null;
        remember("arrived", unitId, unit, label);
        arrived = true;
      } else {
        unit.lat += (dlat / dist) * step;
        unit.lng += (dlng / dist) * step;
        moved = true;
      }
    });
    if (arrived) save();
    else if (moved) saveSoon();
    else if (dirty) save();
  }

  function startTicker() {
    if (tickTimer !== null) return;
    tickTimer = window.setInterval(tick, TICK_MS);
  }

  async function start() {
    startBoard = await loadStartBoard();
    const saved = readSaved();
    state = clone(saved || startBoard);
    ensureLights();
    save();
    startTicker();
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") save();
    });
    return snapshot();
  }

  function snapshot() {
    return clone(state);
  }

  function dispatch(body) {
    const unitId = body && body.unitId;
    const lat = Number(body && body.lat);
    const lng = Number(body && body.lng);
    const label = String((body && body.label) || "Dropped pin");
    if (!unitId || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return { ok: false, status: 400, error: "Send unitId, lat, and lng." };
    }
    const unit = state.units[unitId];
    if (!unit) return { ok: false, status: 404, error: "Unknown unit." };
    unit.status = "En route";
    unit.place = label;
    unit.dest = { lat, lng, label };
    unit.lightsOnAt = Date.now() / 1000;
    remember("dispatch", unitId, unit, label);
    save();
    return { ok: true, id: unitId, unit: clone(unit) };
  }

  async function zipLookup(code) {
    if (!/^\d{5}$/.test(code)) {
      return { ok: false, error: "Enter a 5-digit ZIP code." };
    }
    const cached = zipCache.get(code);
    if (cached) return { ok: true, ...clone(cached) };

    const query = new URLSearchParams({
      where: `ZCTA5='${code}'`,
      outFields: "ZCTA5",
      returnGeometry: "true",
      outSR: "4326",
      f: "geojson",
    });

    try {
      const response = await fetch(`${ZIP_URL}?${query.toString()}`);
      if (!response.ok) {
        return { ok: false, error: "ZIP lookup failed." };
      }
      const data = await response.json();
      const features = data.features || [];
      const payload = { code, found: Boolean(features.length) };
      if (features.length) {
        payload.geojson = { type: "FeatureCollection", features };
      }
      zipCache.set(code, payload);
      if (zipCache.size > 40) {
        zipCache.delete(zipCache.keys().next().value);
      }
      return { ok: true, ...clone(payload) };
    } catch (error) {
      return {
        ok: false,
        error:
          "ZIP lookup could not reach the Census map service from this browser. Try again later, or search by place name.",
      };
    }
  }

  function reset() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
      /* Keep going and restore the in-memory board. */
    }
    state = clone(startBoard);
    ensureLights();
    save();
    return snapshot();
  }

  window.SlocBoard = {
    start,
    snapshot,
    dispatch,
    zipLookup,
    reset,
  };
})();
