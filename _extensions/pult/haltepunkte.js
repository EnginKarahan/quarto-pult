// Filme mit data-halte="Sekunden,Sekunden,…" (oder data-stops) halten an diesen Stellen von selbst an.
// Weiter mit Klick ins Bild oder auf Play. Wer zurückspult, bekommt die späteren Halte wieder.
(function () {
  function einrichten(v) {
    var halte = (v.dataset.halte || v.dataset.stops).split(',').map(Number).sort(function (a, b) { return a - b; });
    var erledigt = {};
    var vorlauf = 0.08;
    function pruefen() {
      if (v.paused) { return; }
      var t = v.currentTime;
      for (var i = 0; i < halte.length; i++) {
        var h = halte[i];
        if (!erledigt[h] && t >= h - vorlauf && t < h + 0.6) {
          erledigt[h] = true;
          v.pause();
          // genau auf das Haltebild springen, aber nur, wenn der Server Springen erlaubt
          // (quarto preview kann das nicht, dann steht der Film bis zu drei Bilder davor)
          if (v.seekable.length && v.seekable.start(0) <= h && v.seekable.end(0) >= h) {
            v.currentTime = h;
          }
          return;
        }
      }
      requestAnimationFrame(pruefen);
    }
    v.addEventListener('play', function () { requestAnimationFrame(pruefen); });
    v.addEventListener('seeked', function () {
      var t = v.currentTime;
      halte.forEach(function (h) { if (h > t + 0.01) { erledigt[h] = false; } });
    });
  }
  document.querySelectorAll('video[data-halte],video[data-stops]').forEach(einrichten);
})();
