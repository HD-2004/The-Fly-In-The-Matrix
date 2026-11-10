// Setup page: draw mask polygons and tripwire lines on a live frame, print YAML.
// Coordinates are normalised to [0, 1] like config.yaml. Nothing is sent to the server.
(function () {
  "use strict";
  var cur = JSON.parse(document.getElementById("current").textContent || "{}");
  var img = document.getElementById("frame");
  var cv = document.getElementById("draw");
  var out = document.getElementById("out");
  var hint = document.getElementById("hint");
  var allowedSel = document.getElementById("allowed");
  var ctx = cv.getContext("2d");
  var masks = (cur.mask || []).map(function (p) { return p.slice(); });
  var wires = (cur.tripwires || []).map(function (w) { return { name: w.name, p1: w.p1, p2: w.p2, allowed: w.allowed }; });
  var open = [];      // mask polygon being drawn
  var start = null;   // first point of a tripwire
  var tool = "mask";
  var hover = null;
  var history = [];

  function r3(v) { return Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000; }
  function pt(e) {
    var b = cv.getBoundingClientRect();
    return [r3((e.clientX - b.left) / b.width), r3((e.clientY - b.top) / b.height)];
  }
  function px(p) { return [p[0] * cv.width, p[1] * cv.height]; }
  function snapshot() { history.push(JSON.stringify([masks, wires, open, start])); if (history.length > 50) history.shift(); }

  function arrowHead(x, y, ang) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - 12 * Math.cos(ang - 0.45), y - 12 * Math.sin(ang - 0.45));
    ctx.moveTo(x, y);
    ctx.lineTo(x - 12 * Math.cos(ang + 0.45), y - 12 * Math.sin(ang + 0.45));
    ctx.stroke();
  }

  function drawWire(w) {
    var a = px(w.p1), b = px(w.p2);
    ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    // positive side = line direction turned 90 degrees on screen (same rule as camwatch/tripwire.py)
    var dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1;
    var nx = dy / n, ny = -dx / n; // (uy, -ux): a top->bottom line points right
    var mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    var ways = w.allowed === "both" ? [1, -1] : [w.allowed === "negative" ? -1 : 1];
    ctx.strokeStyle = "#facc15"; ctx.lineWidth = 3;
    ways.forEach(function (s) {
      var ex = mx + s * nx * 34, ey = my + s * ny * 34;
      ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(ex, ey); ctx.stroke();
      arrowHead(ex, ey, Math.atan2(ey - my, ex - mx));
    });
    ctx.fillStyle = "#fff"; ctx.font = "bold 13px system-ui";
    ctx.fillText(w.name, a[0] + 6, a[1] + 16);
  }

  function poly(p, closed) {
    if (!p.length) return;
    ctx.beginPath();
    var q = px(p[0]); ctx.moveTo(q[0], q[1]);
    for (var i = 1; i < p.length; i++) { q = px(p[i]); ctx.lineTo(q[0], q[1]); }
    if (closed) { ctx.closePath(); ctx.fillStyle = "rgba(244,63,94,.28)"; ctx.fill(); }
    ctx.strokeStyle = "#f43f5e"; ctx.lineWidth = 2; ctx.stroke();
  }

  function render() {
    cv.width = cv.clientWidth * (window.devicePixelRatio || 1);
    cv.height = cv.clientHeight * (window.devicePixelRatio || 1);
    ctx.clearRect(0, 0, cv.width, cv.height);
    masks.forEach(function (m) { poly(m, true); });
    if (open.length) poly(hover ? open.concat([hover]) : open, false);
    wires.forEach(drawWire);
    if (start && hover) drawWire({ name: "", p1: start, p2: hover, allowed: allowedSel.value });
    yaml();
    hint.textContent = tool === "mask"
      ? (open.length ? "Click more corners. Press Finish area when done." : "Click corners of an area to ignore.")
      : (start ? "Click the end of the line." : "Click the start, then the end of a line. The arrow shows the alert way.");
  }

  function yaml() {
    var s = "";
    if (masks.length) {
      s += "    mask:\n";
      masks.forEach(function (m) { s += "      - " + JSON.stringify(m) + "\n"; });
    } else { s += "    mask: []\n"; }
    if (wires.length) {
      if (cur.detector !== "fly_hybrid") s += "    detector: fly_hybrid   # needed for tripwires\n";
      s += "    tripwires:\n";
      wires.forEach(function (w) {
        s += "      - {name: " + w.name + ", p1: " + JSON.stringify(w.p1) + ", p2: " + JSON.stringify(w.p2) +
             ", allowed: " + w.allowed + "}\n";
      });
    }
    out.value = s;
  }

  cv.addEventListener("pointermove", function (e) { hover = pt(e); render(); });
  cv.addEventListener("pointerleave", function () { hover = null; render(); });
  cv.addEventListener("click", function (e) {
    var p = pt(e);
    snapshot();
    if (tool === "mask") { open.push(p); }
    else if (!start) { start = p; }
    else {
      if (p[0] !== start[0] || p[1] !== start[1]) {
        if (wires.length >= 4) { hint.textContent = "At most 4 tripwires per camera."; start = null; return; }
        var name = "line" + (wires.length + 1);
        wires.push({ name: name, p1: start, p2: p, allowed: allowedSel.value });
      }
      start = null;
    }
    render();
  });

  document.querySelectorAll("[data-tool]").forEach(function (b) {
    b.addEventListener("click", function () {
      tool = b.getAttribute("data-tool"); open = []; start = null;
      document.querySelectorAll("[data-tool]").forEach(function (x) { x.classList.toggle("primary", x === b); });
      render();
    });
  });
  document.querySelectorAll("[data-act]").forEach(function (b) {
    b.addEventListener("click", function () {
      var a = b.getAttribute("data-act");
      if (a === "close" && open.length >= 3) { snapshot(); masks.push(open); open = []; }
      if (a === "flip" && wires.length) { snapshot(); var w = wires[wires.length - 1], t = w.p1; w.p1 = w.p2; w.p2 = t; }
      if (a === "undo" && history.length) {
        var h = JSON.parse(history.pop()); masks = h[0]; wires = h[1]; open = h[2]; start = h[3];
      }
      if (a === "reset") { snapshot(); masks = []; wires = []; open = []; start = null; }
      if (a === "reload") { img.src = img.src.split("?")[0] + "?t=" + Date.now(); }
      if (a === "copy") { out.select(); if (navigator.clipboard) navigator.clipboard.writeText(out.value); }
      render();
    });
  });
  allowedSel.addEventListener("change", function () {
    if (wires.length) { snapshot(); wires[wires.length - 1].allowed = allowedSel.value; }
    render();
  });
  img.addEventListener("load", render);
  window.addEventListener("resize", render);
  render();
})();
