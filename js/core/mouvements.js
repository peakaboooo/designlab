/* DesignLab : animations de l'interface (GSAP 3, vendor/gsap/).
   Quatre moments, chacun à sa place pour ne pas se marcher dessus :
   - tirage en mosaïque : Espace / R, l'ancienne image part en tuiles depuis le centre ;
   - seed qui se déchiffre : le champ seed (et la seed du fond du jour) mélange ses lettres ;
   - titre composé à la casse : les lettres de « DesignLab » tombent en place au chargement ;
   - filtre qui réarrange (Flip) : les cartes glissent vers leur nouvelle place ;
   - palette en jeu de cartes : P fait rouler les nuances, « Inverser » les retourne.
   Rien ici ne touche au rendu des outils (déterminisme) : seule l'interface bouge, et le hasard
   des couleurs qui défilent n'a aucune conséquence sur l'image.
   Sans GSAP (fichier absent), chaque fonction ne fait rien et l'interface reste instantanée.
   Volontairement actif sous prefers-reduced-motion : le mouvement fait partie du site
   (même règle que le fond de la bannière et le morphing). */
(function () {
  'use strict';
  var DL = window.DL;
  var gsap = window.gsap;
  var M = DL.mouvements = {};
  if (!gsap) return;
  if (window.Flip) gsap.registerPlugin(window.Flip);
  if (window.SplitText) gsap.registerPlugin(window.SplitText);

  /* ---------- Tirage en mosaïque ----------
     Appelé juste avant que la nouvelle composition soit peinte dans l'aperçu : on découpe
     l'image affichée en tuiles posées par-dessus, puis elles s'envolent en vague depuis le
     centre (stagger en grille) et découvrent la nouvelle image dessous. */
  var mosaique = null;
  M.tirage = function (cv) {
    if (!cv.width || !cv.height || !cv.parentNode) return false;
    if (mosaique) { gsap.killTweensOf(mosaique.children); mosaique.remove(); mosaique = null; }
    var cssW = parseFloat(cv.style.width) || cv.width, cssH = parseFloat(cv.style.height) || cv.height;
    // Tuiles d'environ 56 px : assez pour une vague lisible, assez peu pour rester fluide.
    var nx = Math.max(5, Math.min(14, Math.round(cssW / 56)));
    var ny = Math.max(5, Math.min(14, Math.round(cssH / 56)));
    var boite = document.createElement('div');
    boite.className = 'tirage';
    boite.setAttribute('aria-hidden', 'true');
    boite.style.width = cssW + 'px';
    boite.style.height = cssH + 'px';
    var tuiles = [];
    for (var y = 0; y < ny; y++) {
      for (var x = 0; x < nx; x++) {
        var sx = Math.floor(x * cv.width / nx), sy = Math.floor(y * cv.height / ny);
        var sw = Math.floor((x + 1) * cv.width / nx) - sx, sh = Math.floor((y + 1) * cv.height / ny) - sy;
        var t = document.createElement('canvas');
        t.width = Math.max(1, sw); t.height = Math.max(1, sh);
        t.getContext('2d').drawImage(cv, sx, sy, sw, sh, 0, 0, sw, sh);
        t.style.left = (100 * x / nx) + '%';
        t.style.top = (100 * y / ny) + '%';
        // Un pixel de recouvrement : aucune ligne de jour entre deux tuiles au départ.
        t.style.width = 'calc(' + (100 / nx) + '% + 1px)';
        t.style.height = 'calc(' + (100 / ny) + '% + 1px)';
        boite.appendChild(t);
        tuiles.push(t);
      }
    }
    cv.parentNode.appendChild(boite);
    mosaique = boite;
    // Chaque tuile se retourne comme une carte (axe vertical, sens alterné en damier) : à 90°
    // elle n'est plus qu'un trait, l'image neuve se découvre dessous sans fondu ni mélange.
    // Les tuiles qui se rétrécissaient en tournant brouillaient deux images trop proches.
    gsap.set(tuiles, { transformPerspective: 600 });
    gsap.to(tuiles, {
      duration: 0.46,
      rotationY: function (i) { return ((i % nx) + Math.floor(i / nx)) % 2 ? -92 : 92; },
      scale: 0.94,
      ease: 'power2.in',
      stagger: { grid: [ny, nx], from: 'center', amount: 0.5 },
      onComplete: function () { if (mosaique === boite) mosaique = null; boite.remove(); }
    });
    return true;
  };

  /* ---------- Texte qui se déchiffre ----------
     Les caractères se fixent de gauche à droite, le reste défile au hasard : on voit la seed
     « tirée ». Marche sur un champ (value) comme sur un élément (textContent). */
  var SIGNES = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  M.dechiffrer = function (el, fin, duree) {
    if (!el) return;
    var champ = el.tagName === 'INPUT';
    function ecrire(t) { if (champ) el.value = t; else el.textContent = t; }
    // Un tirage pendant le précédent : on arrête l'ancien déchiffrage, le nouveau repart.
    if (el._dechiffre) el._dechiffre.kill();
    var p = { k: 0 };
    el._dechiffre = gsap.to(p, {
      k: 1,
      duration: duree || 0.5,
      ease: 'power1.out',
      onUpdate: function () {
        var n = Math.floor(p.k * fin.length), t = fin.slice(0, n);
        for (var i = n; i < fin.length; i++) t += SIGNES[Math.floor(Math.random() * SIGNES.length)];
        ecrire(t);
      },
      onComplete: function () { ecrire(fin); el._dechiffre = null; }
    });
  };

  /* ---------- Titre composé à la casse ----------
     Les lettres tombent une à une et se redressent en se posant, comme des caractères en
     plomb rangés dans un composteur. Une fois posées, le titre redevient du texte simple. */
  // Rend une promesse tenue quand les lettres sont posées (app.js attend ce moment pour rendre).
  M.titre = function (h1) {
    if (!h1 || !window.SplitText) return Promise.resolve();
    var fini, promesse = new Promise(function (ok) { fini = ok; });
    // Masqué jusqu'au découpage : sinon le titre s'affiche posé, disparaît, puis tombe (clignotement
    // visible depuis que l'accueil apparaît avant la police). Rendu visible quoi qu'il arrive à 3 s.
    h1.style.visibility = 'hidden';
    var montrer = function () { h1.style.visibility = ''; };
    setTimeout(montrer, 3000);
    var lancer = function () {
      /* La chute est confiée au navigateur (Element.animate sur transform et opacity), pas au
         tic de GSAP : ces animations tournent sur le compositeur et continuent pendant qu'un
         rendu occupe le fil principal. Le fond du jour et les bibliothèques se préparent donc
         pendant que les lettres tombent, au lieu d'attendre 1,5 s. Mêmes valeurs qu'avant :
         yPercent -95, rotation ±16°, 950 ms, 55 ms d'écart, back.out(1.5) ≈ courbe ci-dessous. */
      try {
        var decoupe = window.SplitText.create(h1, { type: 'chars', aria: 'auto' });
        var chars = decoupe.chars;
        if (!chars.length || !chars[0].animate) { decoupe.revert(); fini(); montrer(); return; }
        var animations = chars.map(function (c, i) {
          var r = gsap.utils.random(-16, 16);
          return c.animate([
            { transform: 'translateY(-95%) rotate(' + r + 'deg)', opacity: 0 },
            { transform: 'translateY(0) rotate(0deg)', opacity: 1 }
          ], { duration: 950, delay: 100 + i * 55, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)', fill: 'backwards' });
        });
        animations[animations.length - 1].finished.then(function () { decoupe.revert(); fini(); }, function () { decoupe.revert(); fini(); });
      } catch (e) {
        console.error('Animation du titre', e);
        fini();
      }
      // Les lettres sont à leur point de départ (fill: backwards) : on peut montrer le titre.
      montrer();
    };
    // Les lettres se mesurent avec la vraie police (Annotation Mono), pas avec la police de repli.
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(lancer); else lancer();
    return promesse;
  };

  /* ---------- Filtre qui réarrange (Flip) ----------
     capturer() avant de toucher à la grille, rejouer() après : les cartes restées visibles
     glissent de leur ancienne place à la nouvelle, celles qui apparaissent arrivent en fondu.
     Celles qui sortent disparaissent tout de suite (elles sont en display: none). */
  var dernierFlip = null;
  M.capturer = function (elements) {
    if (!window.Flip) return null;
    return window.Flip.getState(elements);
  };
  M.rejouer = function (etat, options) {
    if (!etat) return;
    if (dernierFlip) dernierFlip.kill();
    options = options || {};
    dernierFlip = window.Flip.from(etat, {
      duration: options.duree || 0.5,
      ease: 'power3.inOut',
      nested: !!options.imbrique,
      stagger: options.decale || 0.012,
      onEnter: function (els) {
        return gsap.fromTo(els, { opacity: 0, scale: 0.92 }, { opacity: 1, scale: 1, duration: 0.4, ease: 'power2.out', stagger: 0.02 });
      },
      onComplete: function () { dernierFlip = null; }
    });
  };

  /* Changement d'affichage (Mosaïque, Planche, Liste, Tableau) : la mise en page change du
     tout au tout. Animer les cartes entières fait refluer leur texte lettre par lettre pendant
     le vol : seules les vignettes volent vers leur nouvelle place (absolute), les textes
     se cachent le temps du vol puis reviennent en fondu. */
  M.reorganiser = function (grille, changer) {
    if (!window.Flip || !grille) { changer(); return; }
    var vignettes = grille.querySelectorAll('li:not([hidden]) .carte-vignette');
    var etat = window.Flip.getState(vignettes);
    if (dernierFlip) dernierFlip.kill();
    changer();
    var textes = grille.querySelectorAll('li:not([hidden]) .carte-corps, li:not([hidden]) .carte-tete');
    gsap.killTweensOf(textes);
    gsap.set(textes, { opacity: 0 });
    dernierFlip = window.Flip.from(etat, {
      absolute: true,
      duration: 0.6,
      ease: 'power3.inOut',
      stagger: 0.006,
      onComplete: function () {
        dernierFlip = null;
        gsap.to(textes, { opacity: 1, duration: 0.3, ease: 'power1.out', stagger: 0.004, clearProps: 'opacity' });
      }
    });
  };

  /* ---------- Palette en jeu de cartes ----------
     rouler() : chaque nuance libre défile comme le rouleau d'une machine à sous (couleurs de
     passage tirées des palettes prédéfinies) et s'arrête sur sa nouvelle couleur, en décalé.
     retourner() : chaque nuance se retourne comme une carte et montre son négatif.
     Les nuances verrouillées (Fixe) ne bougent pas. */
  function couleursDePassage(n) {
    var toutes = [];
    (DL.palettesPredefinies || []).forEach(function (p) { toutes = toutes.concat(p.couleurs); });
    var r = [];
    for (var i = 0; i < n; i++) r.push(toutes.length ? toutes[Math.floor(Math.random() * toutes.length)] : '#888888');
    return r;
  }
  function calquePour(input) {
    var c = document.createElement('div');
    c.className = 'nuance-calque';
    c.setAttribute('aria-hidden', 'true');
    c.style.left = input.offsetLeft + 'px';
    c.style.top = input.offsetTop + 'px';
    c.style.width = input.offsetWidth + 'px';
    c.style.height = input.offsetHeight + 'px';
    input.parentNode.appendChild(c);
    return c;
  }
  M.rouler = function (zone, avant, apres, verrous) {
    if (!zone) return;
    zone.querySelectorAll('.nuance').forEach(function (n, i) {
      if ((verrous && verrous[i]) || !avant[i] || avant[i] === apres[i]) return;
      var input = n.querySelector('input[type="color"]');
      if (!input) return;
      var calque = calquePour(input);
      var bande = document.createElement('div');
      bande.className = 'nuance-bande';
      var suite = [avant[i]].concat(couleursDePassage(5), [apres[i]]);
      suite.forEach(function (c) {
        var case_ = document.createElement('span');
        case_.style.background = c;
        bande.appendChild(case_);
      });
      calque.appendChild(bande);
      gsap.fromTo(bande, { yPercent: 0 }, {
        yPercent: -100 * (suite.length - 1) / suite.length,
        duration: 0.75 + i * 0.09,
        ease: 'back.out(1.1)',
        onComplete: function () { calque.remove(); }
      });
    });
  };
  M.retourner = function (zone, avant, apres, verrous) {
    if (!zone) return;
    zone.querySelectorAll('.nuance').forEach(function (n, i) {
      if ((verrous && verrous[i]) || !avant[i] || avant[i] === apres[i]) return;
      var input = n.querySelector('input[type="color"]');
      if (!input) return;
      var calque = calquePour(input);
      calque.style.background = avant[i];
      var tl = gsap.timeline({ delay: i * 0.06, onComplete: function () { calque.remove(); } });
      tl.to(calque, { rotationY: 90, transformPerspective: 400, duration: 0.2, ease: 'power2.in' })
        .set(calque, { opacity: 0 })
        .fromTo(input, { rotationY: -90, transformPerspective: 400 }, { rotationY: 0, duration: 0.26, ease: 'power2.out', clearProps: 'transform' });
    });
  };
})();
