(() => {
  const ALERT_YARDS = 500;
  const METERS_PER_YARD = 0.9144;
  const ALERT_METERS = ALERT_YARDS * METERS_PER_YARD;
  const TIME_SCALE = 4;
  const USER_SPEED = 14 * TIME_SCALE;
  const EMS_SPEED = 20 * TIME_SCALE;
  const EMS_UNIT = {
    id: "Medic 3",
    agency: "Placentia Fire",
    type: "Ambulance",
  };

  const routes = window.DEMO_ROUTES;
  const userPath = buildPath(routes.user);
  const emsPath = buildPath(routes.ems);

  const startSheet = document.getElementById("start-sheet");
  const tripSheet = document.getElementById("trip-sheet");
  const navBanner = document.getElementById("nav-banner");
  const alertBanner = document.getElementById("alert-banner");
  const startBtn = document.getElementById("start-btn");
  const endBtn = document.getElementById("end-btn");
  const recenterBtn = document.getElementById("recenter");
  const maneuverIcon = document.getElementById("maneuver-icon");
  const maneuverDistance = document.getElementById("maneuver-distance");
  const maneuverText = document.getElementById("maneuver-text");
  const tripEta = document.getElementById("trip-eta");
  const tripSub = document.getElementById("trip-sub");
  const alertTitle = document.getElementById("alert-title");
  const alertMeta = document.getElementById("alert-meta");
  const alertDistance = document.getElementById("alert-distance");

  const map = L.map("map", {
    zoomControl: false,
    attributionControl: true,
    tap: true,
  }).setView([routes.user[0].lat, routes.user[0].lng], 15);

  L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
    {
      maxZoom: 19,
      attribution: "Tiles &copy; Esri",
    }
  ).addTo(map);

  const routeLine = L.polyline(
    routes.user.map((point) => [point.lat, point.lng]),
    {
      color: "#0a84ff",
      weight: 7,
      opacity: 0.95,
      lineCap: "round",
      lineJoin: "round",
    }
  ).addTo(map);

  L.polyline(
    routes.user.map((point) => [point.lat, point.lng]),
    {
      color: "#ffffff",
      weight: 11,
      opacity: 0.9,
      lineCap: "round",
      lineJoin: "round",
    }
  ).addTo(map);
  routeLine.bringToFront();

  const userMarker = L.marker([routes.user[0].lat, routes.user[0].lng], {
    icon: puckIcon("user"),
    zIndexOffset: 600,
    keyboard: false,
  }).addTo(map);

  let emsMarker = null;
  const alertCircle = L.circle([routes.user[0].lat, routes.user[0].lng], {
    radius: ALERT_METERS,
    color: "#ff3b30",
    weight: 2,
    fillColor: "#ff3b30",
    fillOpacity: 0.1,
  }).addTo(map);
  let follow = true;
  let running = false;
  let startedAt = 0;
  let lastFrameAt = 0;
  let simSeconds = 0;
  let frame = 0;
  let lastAlert = false;

  map.fitBounds(routeLine.getBounds(), { padding: [80, 80] });

  map.on("dragstart", () => {
    follow = false;
  });

  startBtn.addEventListener("click", startDemo);
  endBtn.addEventListener("click", resetDemo);
  recenterBtn.addEventListener("click", () => {
    follow = true;
    const pose = pointAt(userPath, currentUserMeters());
    map.setView([pose.lat, pose.lng], 15, { animate: true });
  });

  function startDemo() {
    running = true;
    follow = true;
    startedAt = performance.now();
    lastFrameAt = startedAt;
    simSeconds = 0;
    lastAlert = false;
    startSheet.hidden = true;
    tripSheet.hidden = false;
    navBanner.hidden = false;
    recenterBtn.hidden = false;
    alertBanner.hidden = true;
    hideEms();
    updateDriverCircle(routes.user[0]);
    map.setView([routes.user[0].lat, routes.user[0].lng], 15);
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(tick);
  }

  function resetDemo() {
    const finished = tripEta.textContent === "Arrived";
    running = false;
    simSeconds = 0;
    lastAlert = false;
    cancelAnimationFrame(frame);
    hideEms();
    alertBanner.hidden = true;
    tripSheet.hidden = true;
    navBanner.hidden = true;
    recenterBtn.hidden = true;
    startSheet.hidden = false;
    startBtn.textContent = finished ? "Replay demo" : "Start demo";
    maneuverDistance.textContent = "0 ft";
    maneuverText.textContent = "Start driving";
    userMarker.setLatLng([routes.user[0].lat, routes.user[0].lng]);
    userMarker.setIcon(puckIcon("user", headingAt(userPath, 0)));
    updateDriverCircle(routes.user[0]);
    map.fitBounds(routeLine.getBounds(), { padding: [80, 80] });
  }

  function tick(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - lastFrameAt) / 1000);
    lastFrameAt = now;
    simSeconds += lastAlert ? dt * 0.28 : dt;
    const userMeters = Math.min(userPath.total, USER_SPEED * simSeconds);
    const emsMeters = Math.min(emsPath.total, EMS_SPEED * simSeconds);
    const user = pointAt(userPath, userMeters);
    const ems = pointAt(emsPath, emsMeters);
    const distance = haversine(user, ems);
    const nearby = distance <= ALERT_METERS;

    userMarker.setLatLng([user.lat, user.lng]);
    userMarker.setIcon(puckIcon("user", user.heading));
    updateDriverCircle(user);

    if (nearby) {
      showEms(ems, user, distance);
    } else {
      hideEms();
    }

    if (nearby && !lastAlert && navigator.vibrate) {
      navigator.vibrate([80, 40, 80]);
    }
    lastAlert = nearby;

    updateNav(userMeters);
    updateTrip(userMeters);

    if (follow) {
      map.setView([user.lat, user.lng], 15, { animate: false });
    }

    if (userMeters >= userPath.total) {
      running = false;
      startBtn.textContent = "Replay demo";
      tripEta.textContent = "Arrived";
      tripSub.textContent = routes.destination;
      maneuverDistance.textContent = "Done";
      maneuverText.textContent = `Arrive at ${routes.destination}`;
      maneuverIcon.innerHTML = iconSvg("arrive");
      return;
    }

    frame = requestAnimationFrame(tick);
  }

  function updateDriverCircle(user) {
    alertCircle.setLatLng([user.lat, user.lng]);
    alertCircle.setRadius(ALERT_METERS);
  }

  function showEms(ems, user, distanceMeters) {
    if (!emsMarker) {
      emsMarker = L.marker([ems.lat, ems.lng], {
        icon: puckIcon("ems", ems.heading),
        zIndexOffset: 700,
        keyboard: false,
      }).addTo(map);
    } else {
      emsMarker.setLatLng([ems.lat, ems.lng]);
      emsMarker.setIcon(puckIcon("ems", ems.heading));
    }

    const yards = Math.max(1, Math.round(distanceMeters / METERS_PER_YARD));
    alertBanner.hidden = false;
    alertTitle.textContent = EMS_UNIT.id;
    alertMeta.textContent = `${EMS_UNIT.agency} · ${EMS_UNIT.type}`;
    alertDistance.textContent = `${yards} yards · ${relativePlace(user, ems)}`;
  }

  function hideEms() {
    alertBanner.hidden = true;
    if (emsMarker) {
      map.removeLayer(emsMarker);
      emsMarker = null;
    }
  }

  function updateNav(userMeters) {
    const next = nextStep(userMeters);
    const remaining = Math.max(0, next.atMeters - userMeters);
    maneuverDistance.textContent = formatDriveDistance(remaining);
    maneuverText.textContent = next.instruction;
    maneuverIcon.innerHTML = iconSvg(next.kind);
  }

  function updateTrip(userMeters) {
    const remaining = Math.max(0, userPath.total - userMeters);
    const minutes = Math.max(1, Math.round(remaining / 14 / 60));
    tripEta.textContent = `${minutes} min`;
    tripSub.textContent = `${formatMiles(remaining)} · ${routes.destination}`;
  }

  function nextStep(userMeters) {
    const steps = routes.steps;
    let traveled = 0;
    for (let i = 0; i < steps.length; i += 1) {
      const step = steps[i];
      const next = steps[i + 1];
      const end = traveled + step.distance;
      if (userMeters < end - 8 || !next) {
        if (!next) {
          return {
            atMeters: userPath.total,
            instruction: `Arrive at ${routes.destination}`,
            kind: "arrive",
          };
        }
        return {
          atMeters: end,
          instruction: instructionFor(next),
          kind: next.type === "arrive" ? "arrive" : next.modifier || next.type,
        };
      }
      traveled = end;
    }
    return {
      atMeters: userPath.total,
      instruction: `Arrive at ${routes.destination}`,
      kind: "arrive",
    };
  }

  function instructionFor(step) {
    if (step.type === "arrive") return `Arrive at ${routes.destination}`;
    if (step.type === "depart") {
      return step.name ? `Head toward ${step.name}` : "Start driving";
    }
    const turn = step.modifier ? `Turn ${step.modifier}` : "Continue";
    return step.name ? `${turn} onto ${step.name}` : turn;
  }

  function currentUserMeters() {
    if (!startedAt) return 0;
    return Math.min(userPath.total, USER_SPEED * simSeconds);
  }

  function relativePlace(user, ems) {
    const bearingToEms = bearing(user, ems);
    const delta = ((bearingToEms - user.heading + 540) % 360) - 180;
    if (Math.abs(delta) <= 50) return "ahead";
    if (Math.abs(delta) >= 130) return "behind";
    return delta > 0 ? "to the right" : "to the left";
  }

  function formatDriveDistance(meters) {
    const feet = meters * 3.28084;
    if (feet < 1000) return `${Math.max(10, Math.round(feet / 10) * 10)} ft`;
    return `${(meters / 1609.344).toFixed(1)} mi`;
  }

  function formatMiles(meters) {
    return `${(meters / 1609.344).toFixed(1)} mi`;
  }

  function puckIcon(kind, heading = 0) {
    const label = kind === "ems" ? `<div class="ems-label">${EMS_UNIT.id}</div>` : "";
    return L.divIcon({
      className: "",
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      html: `<div class="${kind}-puck">${label}<div class="halo"></div><div class="core"></div></div>`,
    });
  }

  function iconSvg(kind) {
    if (kind === "right" || kind === "turn right") {
      return `<svg viewBox="0 0 24 24"><path d="M7 19V9a4 4 0 0 1 4-4h6"/><path d="M14 2l5 3-5 3"/></svg>`;
    }
    if (kind === "left" || kind === "turn left") {
      return `<svg viewBox="0 0 24 24"><path d="M17 19V9a4 4 0 0 0-4-4H7"/><path d="M10 2L5 5l5 3"/></svg>`;
    }
    if (kind === "arrive") {
      return `<svg viewBox="0 0 24 24"><path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.2"/></svg>`;
    }
    return `<svg viewBox="0 0 24 24"><path d="M12 19V5"/><path d="M6 11l6-6 6 6"/></svg>`;
  }

  function buildPath(points) {
    const segs = [];
    let total = 0;
    for (let i = 1; i < points.length; i += 1) {
      const dist = haversine(points[i - 1], points[i]);
      segs.push({ from: points[i - 1], to: points[i], start: total, dist });
      total += dist;
    }
    return { points, segs, total };
  }

  function pointAt(path, meters) {
    if (!path.segs.length) {
      return { ...path.points[0], heading: 0 };
    }
    if (meters <= 0) {
      return { ...path.points[0], heading: headingAt(path, 0) };
    }
    if (meters >= path.total) {
      const last = path.points[path.points.length - 1];
      return { ...last, heading: headingAt(path, path.total) };
    }
    const seg =
      path.segs.find((item) => meters <= item.start + item.dist) ||
      path.segs[path.segs.length - 1];
    const t = seg.dist === 0 ? 0 : (meters - seg.start) / seg.dist;
    return {
      lat: seg.from.lat + (seg.to.lat - seg.from.lat) * t,
      lng: seg.from.lng + (seg.to.lng - seg.from.lng) * t,
      heading: bearing(seg.from, seg.to),
    };
  }

  function headingAt(path, meters) {
    if (!path.segs.length) return 0;
    if (meters <= 0) return bearing(path.segs[0].from, path.segs[0].to);
    const seg =
      path.segs.find((item) => meters <= item.start + item.dist) ||
      path.segs[path.segs.length - 1];
    return bearing(seg.from, seg.to);
  }

  function haversine(a, b) {
    const toRad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * toRad;
    const dLng = (b.lng - a.lng) * toRad;
    const lat1 = a.lat * toRad;
    const lat2 = b.lat * toRad;
    const h =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.sqrt(h));
  }

  function bearing(a, b) {
    const toRad = Math.PI / 180;
    const lat1 = a.lat * toRad;
    const lat2 = b.lat * toRad;
    const dLng = (b.lng - a.lng) * toRad;
    const y = Math.sin(dLng) * Math.cos(lat2);
    const x =
      Math.cos(lat1) * Math.sin(lat2) -
      Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  }
})();
