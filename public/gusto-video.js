// Vidéo de présentation de Gusto : aperçu muet quand elle est à l'écran, son et commandes au clic.
(function () {
  var calme = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var eco = navigator.connection && navigator.connection.saveData;
  var jouer = function (v) { var p = v.play(); if (p && p.catch) p.catch(function () {}); };
  Array.prototype.forEach.call(document.querySelectorAll('[data-gv]'), function (bloc) {
    var v = bloc.querySelector('video'), bouton = bloc.querySelector('button');
    if (!v || !bouton) return;
    var avecSon = false;
    var lancer = function () {
      if (avecSon) return;
      avecSon = true;
      v.loop = false; v.muted = false; v.controls = true;
      try { v.currentTime = 0; } catch (e) {}
      bloc.classList.add('on');
      jouer(v);
    };
    bouton.addEventListener('click', function (e) { e.stopPropagation(); lancer(); });
    bloc.addEventListener('click', lancer);
    if (!('IntersectionObserver' in window)) return;
    new IntersectionObserver(function (entrees) {
      entrees.forEach(function (e) {
        if (!e.isIntersecting) { v.pause(); return; }
        if (!avecSon && !calme && !eco) jouer(v);
      });
    }, { threshold: 0.5 }).observe(bloc);
  });
})();
