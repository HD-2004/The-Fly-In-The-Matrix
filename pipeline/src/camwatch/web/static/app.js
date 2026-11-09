// camwatch UI behaviour. Plain JS, no libraries (CSP: script-src 'self').
(function () {
  // live snapshot fallback refresh
  document.querySelectorAll('img[data-refresh]').forEach(function (img) {
    var base = img.getAttribute('src').split('?')[0];
    setInterval(function () { if (img.offsetParent) img.src = base + '?_=' + Date.now(); }, Number(img.dataset.refresh));
  });
  // live stream -> snapshot fallback when MSE/mp4 fails
  document.querySelectorAll('video[data-fallback]').forEach(function (v) {
    v.addEventListener('error', function () {
      v.style.display = 'none';
      var img = document.getElementById(v.dataset.fallback);
      if (img) img.style.display = 'block';
    });
  });
  // event cards: short muted preview on hover (Frigate-style), desktop pointers only
  if (window.matchMedia('(hover: hover)').matches) {
    document.querySelectorAll('.thumb[data-preview]').forEach(function (t) {
      var v = null, timer = null;
      t.addEventListener('mouseenter', function () {
        timer = setTimeout(function () {
          if (!v) {
            v = document.createElement('video');
            v.muted = true; v.playsInline = true; v.loop = true; v.preload = 'auto';
            v.src = t.dataset.preview;
            if (t.dataset.seek) v.addEventListener('loadedmetadata', function () { v.currentTime = Number(t.dataset.seek); }, { once: true });
            t.appendChild(v);
          }
          v.play().then(function () { t.classList.add('playing'); }).catch(function () {});
        }, 250);
      });
      t.addEventListener('mouseleave', function () {
        clearTimeout(timer);
        if (v) { v.pause(); t.classList.remove('playing'); }
      });
    });
  }
  // event page: timeline playhead and click-to-seek; jump to the motion
  var player = document.querySelector('.player video');
  var tl = document.querySelector('.timeline');
  if (player && tl) {
    var head = tl.querySelector('.head');
    player.addEventListener('timeupdate', function () {
      if (player.duration) head.style.left = (100 * player.currentTime / player.duration) + '%';
    });
    tl.addEventListener('click', function (e) {
      var r = tl.getBoundingClientRect();
      if (player.duration) player.currentTime = player.duration * (e.clientX - r.left) / r.width;
    });
  }
  document.querySelectorAll('[data-seek-to]').forEach(function (b) {
    b.addEventListener('click', function () {
      if (player) { player.currentTime = Number(b.dataset.seekTo); player.play(); }
    });
  });
  // copy share link
  document.querySelectorAll('[data-copy]').forEach(function (b) {
    b.addEventListener('click', function () {
      navigator.clipboard && navigator.clipboard.writeText(location.href).then(function () {
        var t = b.textContent; b.textContent = 'Copied'; setTimeout(function () { b.textContent = t; }, 1200);
      });
    });
  });
  // theme switch: auto -> dark -> pastel -> auto (saved in this browser only)
  var order = ['auto', 'dark', 'pastel'], names = { auto: 'Auto', dark: 'Dark', pastel: 'Pastel' };
  document.querySelectorAll('[data-theme-toggle]').forEach(function (b) {
    var lbl = b.querySelector('.lbl');
    var cur = function () { return document.documentElement.getAttribute('data-theme') || 'auto'; };
    if (lbl) lbl.textContent = names[cur()];
    b.addEventListener('click', function () {
      var next = order[(order.indexOf(cur()) + 1) % order.length];
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('cw-theme', next); } catch (e) {}
      if (lbl) lbl.textContent = names[next];
    });
  });
  // keyboard: left/right = older/newer event
  document.addEventListener('keydown', function (e) {
    if (e.target.tagName === 'INPUT') return;
    var a = document.querySelector(e.key === 'ArrowLeft' ? 'a[data-key=older]' : e.key === 'ArrowRight' ? 'a[data-key=newer]' : null);
    if (a && a.href) location.href = a.href;
  });
})();
