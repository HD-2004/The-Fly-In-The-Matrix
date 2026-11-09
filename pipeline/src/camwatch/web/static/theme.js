// Runs in <head> before the stylesheet paints, so the saved theme never flashes.
(function () {
  var t = 'auto';
  try { t = localStorage.getItem('cw-theme') || 'auto'; } catch (e) {}
  document.documentElement.setAttribute('data-theme', t);
})();
