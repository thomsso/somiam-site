// Haut de page Gusto : la vidéo tourne sans le son quand elle est à l'écran ; son et commandes au toucher ; les trois temps suivent la lecture.
(function () {
  var bloc = document.querySelector('[data-hv-vid]');
  if (!bloc) return;
  var v = bloc.querySelector('video'), son = document.querySelector('.hv-son');
  var temps = [].slice.call(document.querySelectorAll('.hv-temps button'));
  var calme = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var eco = navigator.connection && navigator.connection.saveData;
  var jouer = function () { var p = v.play(); if (p && p.catch) p.catch(function () {}); };
  var avecSon = false;
  var lancer = function () {
    if (avecSon) return;
    avecSon = true;
    v.loop = false; v.muted = false; v.controls = true;
    try { v.currentTime = 0; } catch (e) {}
    bloc.classList.add('on');
    jouer();
  };
  if (son) son.addEventListener('click', function (e) { e.stopPropagation(); lancer(); });
  bloc.addEventListener('click', lancer);
  temps.forEach(function (b) {
    b.addEventListener('click', function () { try { v.currentTime = +b.dataset.de; } catch (e) {} jouer(); });
  });
  var suivre = function () {
    var t = v.currentTime || 0;
    temps.forEach(function (b) {
      var de = +b.dataset.de, a = +b.dataset.a, p = Math.max(0, Math.min(1, (t - de) / (a - de)));
      b.querySelector('.hv-plein').style.width = (p * 100) + '%';
      b.setAttribute('aria-current', t >= de && t < a ? 'true' : 'false');
    });
    requestAnimationFrame(suivre);
  };
  requestAnimationFrame(suivre);
  if (!('IntersectionObserver' in window)) { if (!calme && !eco) jouer(); return; }
  new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (!e.isIntersecting) { v.pause(); return; }
      if (!avecSon && !calme && !eco) jouer();
    });
  }, { threshold: 0.4 }).observe(bloc);
})();
