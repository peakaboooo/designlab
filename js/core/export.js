/* DesignLab : export haute définition.
   Jamais d'agrandissement de l'aperçu : on re-rend l'outil à la taille demandée, avec la même
   seed, sur une surface hors écran dédiée (détruite ensuite pour libérer la mémoire). */
(function () {
  'use strict';
  var DL = window.DL;

  DL.nomFichier = function (outil, etat, ext) {
    return outil.id + '-' + etat.seed + '-' + etat.format.w + 'x' + etat.format.h + '.' + ext;
  };

  DL.telecharger = function (blob, nom) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = nom;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Révocation différée : certains navigateurs lisent l'URL après le clic.
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  };

  function versBlob(canvas, mime, qualite) {
    return new Promise(function (ok, ko) {
      canvas.toBlob(function (b) {
        if (b) ok(b);
        else ko(new Error("Le navigateur n'a pas pu encoder une image de cette taille. Essayez un format plus petit."));
      }, mime, qualite);
    });
  }

  // Taille lisible : en Ko sous 1 Mo (un petit PNG affichait « 0.0 Mo »).
  function mo(octets) {
    if (octets < 1048576) return Math.max(1, Math.round(octets / 1024)) + ' Ko';
    return (octets / 1048576).toFixed(octets > 10485760 ? 0 : 1) + ' Mo';
  }

  // Avertissement mémoire : un canvas RGBA coûte 4 octets par pixel, et Safari/iOS refuse
  // les canvas au-delà d'environ 16,7 millions de pixels.
  DL.alerteTaille = function (w, h) {
    var px = w * h;
    if (px <= DL.PIXELS_ALERTE) return '';
    return 'Grande image : environ ' + Math.round(px * 4 / 1048576) + ' Mo de mémoire pendant le rendu. ' +
      "Sur téléphone ou sous Safari, l'export peut échouer au-delà de 4096 × 4096.";
  };

  /* Exporte l'état courant. type : 'png' | 'jpeg' | 'svg'. suivi(etape, fraction|null).
     regard (facultatif) : { tuile(t, w, h), image(canvas, w, h), lache(), encode(blob) }, pour
     montrer l'image réelle pendant qu'elle se fait (tuiles calculées, puis image entière pendant
     l'encodage). lache() est appelé juste avant que la surface hors écran soit détruite. */
  DL.exporter = async function (outil, etat, type, qualite, suivi, regard) {
    var w = etat.format.w, h = etat.format.h;
    suivi = suivi || function () {};
    regard = regard || {};

    if (type === 'svg') {
      suivi('Rendu vectoriel ' + w + ' × ' + h + '…', null);
      await DL.ceder();
      var svg = await DL.rendreSVG(outil, etat, w, h);
      var blobSvg = new Blob([svg], { type: 'image/svg+xml' });
      DL.telecharger(blobSvg, DL.nomFichier(outil, etat, 'svg'));
      return { nom: DL.nomFichier(outil, etat, 'svg'), taille: blobSvg.size };
    }

    var e = DL.copierEtat(etat);
    // JPEG n'a pas de canal alpha : un fond transparent deviendrait noir.
    if (type === 'jpeg') e.transparent = false;
    var mime = type === 'jpeg' ? 'image/jpeg' : 'image/png';

    suivi('Rendu ' + w + ' × ' + h + '…', null);
    await DL.ceder();
    var blob = await DL.rendre(outil, e, w, h, {
      dediee: true,
      progression: function (f, t) {
        suivi('Rendu par tuiles ' + Math.round(f * 100) + ' %', f);
        if (t && regard.tuile) regard.tuile(t, w, h);
      },
      vers: async function (canvas) {
        if (regard.image) regard.image(canvas, w, h);
        suivi('Encodage ' + type.toUpperCase() + '…', null);
        await DL.ceder();
        var b = await versBlob(canvas, mime, type === 'jpeg' ? qualite : undefined);
        if (regard.lache) regard.lache();
        return b;
      }
    });
    if (regard.encode) regard.encode(blob);
    var nom = DL.nomFichier(outil, e, type === 'jpeg' ? 'jpg' : 'png');
    DL.telecharger(blob, nom);
    return { nom: nom, taille: blob.size };
  };

  /* Modale d'export : lit l'outil et l'état courants via contexte() au moment de l'ouverture. */
  DL.initExport = function (contexte) {
    var dlg = document.getElementById('dlg-export');
    if (!dlg) return;
    var $ = function (id) { return document.getElementById(id); };
    var qualite = $('export-qualite'), qualiteV = $('export-qualite-v');
    var barre = $('export-barre'), barreBoite = barre.parentNode;
    var enCours = false;

    function typeChoisi() { return dlg.querySelector('input[name="type"]:checked').value; }

    function majResume() {
      var c = contexte(), e = c.etat, t = typeChoisi();
      $('export-qualite-ligne').hidden = t !== 'jpeg';
      var txt = DL.nomFichier(c.outil, e, t === 'jpeg' ? 'jpg' : t);
      if (t === 'svg') txt += ' · vectoriel, taille de référence ' + e.format.w + ' × ' + e.format.h;
      else txt += ' · ' + e.format.w + ' × ' + e.format.h + ' px';
      if (t === 'png' && e.transparent) txt += ' · fond transparent';
      if (t === 'jpeg' && e.transparent) txt += ' · fond opaque (JPEG sans transparence)';
      $('export-resume').textContent = txt;
      var alerte = t === 'svg' ? '' : DL.alerteTaille(e.format.w, e.format.h);
      $('export-alerte').hidden = !alerte;
      $('export-alerte').textContent = alerte;
    }

    function suivi(etape, f) {
      $('export-etape').textContent = etape;
      barreBoite.classList.toggle('indetermine', f === null);
      barre.style.width = f === null ? '' : Math.round(f * 100) + '%';
    }

    /* La taille se choisit dans la fenêtre d'export : le bloc Format du panneau y est déplacé
       pendant qu'elle est ouverte, puis rendu au panneau. Mêmes éléments, mêmes écouteurs :
       aucune copie à synchroniser, et l'aperçu derrière suit le cadrage choisi. */
    var formatCorps = $('format-corps'), formatPanneau = formatCorps && formatCorps.parentNode;
    function rendreFormat() { if (formatCorps && formatCorps.parentNode !== formatPanneau) formatPanneau.appendChild(formatCorps); }
    dlg.addEventListener('close', rendreFormat);
    if ($('b-perso')) $('b-perso').addEventListener('click', function () { setTimeout(majResume, 0); });

    DL.ouvrirExport = function () {
      var c = contexte();
      if (!c) return;
      if (formatCorps) $('export-format').appendChild(formatCorps);
      var svgDispo = !!c.outil.vectoriel;
      $('choix-svg').hidden = !svgDispo;
      if (!svgDispo && typeChoisi() === 'svg') dlg.querySelector('input[value="png"]').checked = true;
      if (!enCours) { $('export-progression').hidden = true; }
      majResume();
      if (!dlg.open) dlg.showModal();
      $('b-lancer-export').focus();
    };

    // Après les écouteurs du format (app.js) : l'état est déjà à jour quand on relit le résumé.
    dlg.addEventListener('change', function () { setTimeout(majResume, 0); });
    qualite.addEventListener('input', function () { qualiteV.textContent = qualite.value; DL.majRempli(qualite); });
    DL.majRempli(qualite);

    /* ---------- Chantier : l'export se voit pendant qu'il se fait ----------
       Rien n'est simulé. Outils WebGL (rendu par tuiles) : chaque tuile apparaît au moment où
       elle est calculée, un cadre montre celle qui vient d'arriver. Autres outils (rendu d'un
       seul tenant) : l'image entière apparaît dès qu'elle est calculée, pendant l'encodage.
       Loupe : le vrai pixel à 100 % sous le pointeur, lu dans la surface d'export tant qu'elle
       existe, puis dans l'image encodée (décodée une fois, si elle tient en mémoire). */
    var chantier = $('export-chantier'), chImg = $('chantier-image'), chTuile = $('chantier-tuile');
    var loupe = $('chantier-loupe'), loupeCv = loupe.querySelector('canvas'), aide = $('chantier-aide');
    var LOUPE = 132;              // côté de la loupe, en pixels CSS (= pixels de l'image à 100 %)
    var source = null;            // ce que lit la loupe : surface d'export, puis image décodée
    var echelle = 1;              // pixels du chantier (CSS) par pixel d'export

    function libererSource() {
      if (source && source.close) source.close(); // ImageBitmap : mémoire rendue tout de suite
      source = null;
    }
    function preparerChantier(w, h) {
      libererSource();
      chantier.hidden = false;
      aide.hidden = true;
      chTuile.hidden = true;
      loupe.hidden = true;
      var dispoW = chantier.parentNode.clientWidth || 360, dispoH = Math.min(300, window.innerHeight * 0.36);
      echelle = Math.min(dispoW / w, dispoH / h);
      var cw = Math.max(1, Math.round(w * echelle)), chh = Math.max(1, Math.round(h * echelle));
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      chImg.width = Math.round(cw * dpr); chImg.height = Math.round(chh * dpr);
      chImg.style.width = cw + 'px'; chImg.style.height = chh + 'px';
      chImg.getContext('2d').clearRect(0, 0, chImg.width, chImg.height);
    }
    function placerTuile(x, y, w, h) {
      chTuile.hidden = false;
      chTuile.style.left = (x * echelle) + 'px'; chTuile.style.top = (y * echelle) + 'px';
      chTuile.style.width = (w * echelle) + 'px'; chTuile.style.height = (h * echelle) + 'px';
    }
    function montrerAide(texte) { aide.textContent = texte; aide.hidden = false; }

    var regard = {
      tuile: function (t, w, h) {
        var k = chImg.width / w;
        chImg.getContext('2d').drawImage(t.canvas, t.x, t.y, t.w, t.h, t.x * k, t.y * k, t.w * k, t.h * k);
        placerTuile(t.x, t.y, t.w, t.h);
        source = t.canvas;
      },
      image: function (canvas) {
        var ctx = chImg.getContext('2d'), parTuiles = !chTuile.hidden;
        ctx.clearRect(0, 0, chImg.width, chImg.height);
        ctx.drawImage(canvas, 0, 0, chImg.width, chImg.height);
        chTuile.hidden = true;
        // Rendu d'un seul tenant : l'image arrive d'un coup, on la pose en fondu.
        if (!parTuiles && chImg.animate) {
          chImg.animate([{ opacity: 0, transform: 'scale(0.985)' }, { opacity: 1, transform: 'none' }],
            { duration: 360, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
        }
        source = canvas;
        montrerAide('Survole l’image : la loupe montre le vrai pixel, à 100 %.');
      },
      lache: function () { source = null; },
      encode: function (blob) {
        // Après l'export : la loupe relit l'image encodée, si elle tient en mémoire.
        var c = contexte(), f = c && c.etat.format;
        if (!f || f.w * f.h > DL.PIXELS_ALERTE || !window.createImageBitmap) {
          montrerAide('Image très grande : la loupe s’arrête avec l’export, pour ménager la mémoire.');
          return;
        }
        createImageBitmap(blob).then(function (b) {
          if (dlg.open) source = b; else b.close();
        }, function () {});
      }
    };

    // Loupe : suit le pointeur (souris, stylet, doigt) au-dessus du chantier.
    function bougerLoupe(ev) {
      if (!source || !source.width) { loupe.hidden = true; return; }
      var r = chImg.getBoundingClientRect();
      var x = (ev.clientX - r.left) / echelle, y = (ev.clientY - r.top) / echelle;
      if (x < 0 || y < 0 || x > source.width || y > source.height) { loupe.hidden = true; return; }
      var dpr = Math.min(window.devicePixelRatio || 1, 2), cote = Math.round(LOUPE * dpr);
      if (loupeCv.width !== cote) { loupeCv.width = loupeCv.height = cote; }
      var ctx = loupeCv.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, cote, cote);
      // LOUPE pixels d'image centrés sous le pointeur, affichés à un pixel CSS chacun : 100 %.
      ctx.drawImage(source, x - LOUPE / 2, y - LOUPE / 2, LOUPE, LOUPE, 0, 0, cote, cote);
      loupe.hidden = false;
      var cr = chantier.getBoundingClientRect();
      var lx = ev.clientX - cr.left, ly = ev.clientY - cr.top;
      // Au-dessus du pointeur (le doigt ne la cache pas) ; en dessous si elle sortirait en haut.
      var haut = ly - LOUPE - 18 < 0 ? ly + 18 : ly - LOUPE - 18;
      loupe.style.transform = 'translate(' + Math.round(lx - LOUPE / 2) + 'px, ' + Math.round(haut) + 'px)';
    }
    chImg.addEventListener('pointermove', bougerLoupe);
    chImg.addEventListener('pointerdown', function (ev) {
      if (chImg.setPointerCapture) chImg.setPointerCapture(ev.pointerId);
      bougerLoupe(ev);
    });
    ['pointerleave', 'pointerup', 'pointercancel'].forEach(function (n) {
      chImg.addEventListener(n, function () { loupe.hidden = true; });
    });
    dlg.addEventListener('close', function () { libererSource(); loupe.hidden = true; });

    $('b-lancer-export').addEventListener('click', async function () {
      if (enCours) return;
      var c = contexte(), t = typeChoisi();
      enCours = true;
      this.disabled = true;
      $('export-progression').hidden = false;
      $('export-alerte').hidden = true;
      // Le SVG ne passe pas par une image : pas de chantier, seulement le texte d'étape.
      if (t === 'svg') { chantier.hidden = true; aide.hidden = true; libererSource(); }
      else preparerChantier(c.etat.format.w, c.etat.format.h);
      try {
        var res = await DL.exporter(c.outil, DL.copierEtat(c.etat), t, parseInt(qualite.value, 10) / 100, suivi, t === 'svg' ? null : regard);
        barreBoite.classList.remove('indetermine');
        barre.style.width = '100%';
        $('export-etape').textContent = 'Téléchargé : ' + res.nom + ' (' + mo(res.taille) + ')';
      } catch (err) {
        console.error(err);
        source = null;
        $('export-progression').hidden = true;
        $('export-alerte').hidden = false;
        // Message lisible avec une action ; le détail technique reste dans la console.
        $('export-alerte').textContent = t === 'svg'
          ? "L'export SVG n'a pas abouti. Essaie le PNG, ou un réglage plus léger."
          : "L'export n'a pas abouti, souvent faute de mémoire. Essaie une taille plus petite (Format ci-dessus).";
      } finally {
        enCours = false;
        this.disabled = false;
      }
    });
  };
})();
