/* DesignLab : application : thème, routeur par hash, accueil, vue outil, raccourcis.
   Tout se construit depuis le registre (DL.outils) : ajouter un outil ne demande aucune
   modification ici. Chargé en dernier, après tous les js/tools/*.js. */
(function () {
  'use strict';
  var DL = window.DL;
  var $ = function (id) { return document.getElementById(id); };

  var TAILLE_VIGNETTE = 360;    // vignettes de l'accueil (seed fixe)
  var APERCU_MAX = 1100;        // plus grand côté de l'aperçu, en pixels de rendu
  var VIGNETTE_HISTO = 120;     // vignettes de l'historique / favoris

  /* ---------- Icônes (Carbon, IBM, Apache 2.0, embarquées dans vendor/icons/carbon-icons.js) ----------
     DL.icone(nom) renvoie un <svg> décoratif (aria-hidden) : le texte du bouton reste le libellé lu.
     Les chaînes viennent du fichier vendor généré, pas de l'utilisateur : innerHTML sans risque.
     Icône inconnue ou fichier absent → chaîne vide, le bouton garde son texte. */
  DL.icone = function (nom) {
    var dessin = window.DL_ICONES && window.DL_ICONES[nom];
    if (!dessin) return '';
    return '<svg class="icone" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true" focusable="false">' + dessin + '</svg>';
  };
  // Balisage statique : data-icone="nom" place l'icône en tête de l'élément.
  document.querySelectorAll('[data-icone]').forEach(function (n) {
    n.insertAdjacentHTML('afterbegin', DL.icone(n.getAttribute('data-icone')));
  });

  /* ---------- Thème ----------
     Sombre par défaut (logiciel de retouche) ; le clair n'existe que s'il a été choisi. */
  function themeCourant() {
    return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  }
  function majBoutonTheme() {
    var b = $('bouton-theme');
    var sombre = themeCourant() === 'dark';
    b.setAttribute('aria-pressed', String(sombre));
    // L'icône montre le thème vers lequel on bascule, comme le libellé.
    b.innerHTML = DL.icone(sombre ? 'sun' : 'moon');
    b.appendChild(DL.el('span', { classe: 'libelle', texte: sombre ? 'Thème clair' : 'Thème sombre' }));
  }
  $('bouton-theme').addEventListener('click', function () {
    var t = themeCourant() === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    DL.stocker('dl:theme', t);
    majBoutonTheme();
  });
  majBoutonTheme();

  /* ---------- Intensité du fond de la bannière ----------
     Le curseur écrit --banniere-intensite sur la bannière elle-même : la valeur l'emporte sur
     celles des thèmes (posées sur :root) et vaut pour les deux thèmes. Choix mémorisé ; sans
     choix, le curseur affiche la valeur par défaut du thème courant. */
  (function () {
    var curseur = $('banniere-intensite'), sortie = $('banniere-valeur');
    var tete = document.querySelector('.accueil-tete');
    if (!curseur || !sortie || !tete) return;
    function afficher(v) { curseur.value = v; sortie.textContent = v; DL.majRempli(curseur); }
    function appliquer(v) {
      tete.style.setProperty('--banniere-intensite', String(v / 100));
      afficher(v);
    }
    var memo = DL.lire('dl:banniere-intensite', null);
    if (typeof memo === 'number' && memo >= 0 && memo <= 100) appliquer(memo);
    // Sans choix mémorisé, on n'écrit rien : chaque thème garde sa propre valeur par défaut.
    else afficher(Math.round(parseFloat(getComputedStyle(tete).getPropertyValue('--banniere-intensite')) * 100) || 55);
    curseur.addEventListener('input', function () {
      var v = Math.round(Number(curseur.value));
      appliquer(v);
      DL.stocker('dl:banniere-intensite', v);
    });
    // Changement de thème sans choix mémorisé : le curseur suit la valeur par défaut du nouveau thème.
    // (Écouteur ajouté après celui du thème : il s'exécute une fois le thème changé.)
    $('bouton-theme').addEventListener('click', function () {
      if (tete.style.getPropertyValue('--banniere-intensite')) return;
      afficher(Math.round(parseFloat(getComputedStyle(tete).getPropertyValue('--banniere-intensite')) * 100) || 55);
    });
    curseur.closest('.banniere-reglage').hidden = false;
  })();

  // Une icône par genre, choisie pour évoquer la technique (pas une décoration).
  var ICONES_FAMILLES = {
    tout: 'apps',
    pixel: 'qr-code',
    champ: 'wind-stream',
    degrade: 'gradient',
    motif: 'type-pattern',
    impression: 'printer',
    typo: 'text--font',
    vecteur: 'pen--fountain',
    textile: '3D-print-mesh',
    volume: 'cube'
  };

  /* Panneaux repliables de l'atelier : l'état ouvert / replié de chacun est mémorisé
     (un panneau replié une fois le reste pour tous les outils). */
  (function () {
    var memo = DL.lire('dl:panneaux', {});
    if (!memo || typeof memo !== 'object') memo = {};
    document.querySelectorAll('details[data-bloc]').forEach(function (d) {
      var cle = d.getAttribute('data-bloc');
      if (typeof memo[cle] === 'boolean') d.open = memo[cle];
      d.addEventListener('toggle', function () {
        memo[cle] = d.open;
        DL.stocker('dl:panneaux', memo);
      });
    });
  })();

  /* ---------- Accueil ---------- */
  var familleActive = 'tout';
  var accueilConstruit = false;

  function construireAccueil() {
    if (accueilConstruit) return;
    accueilConstruit = true;
    // Le titre tombe sur le compositeur (mouvements.js) : les rendus peuvent commencer tout de suite
    // sans figer ses lettres. Le fond du jour passe en premier (il est en tête de file), puis les
    // bibliothèques de dessin (p5, Paper…), pour que l'atelier soit prêt au premier clic.
    if (DL.mouvements.titre) DL.mouvements.titre($('titre-accueil'));
    ouvrirFile();
    enFile(function () { return DL.chargerBibliotheques(); });

    // Boutons de famille (seulement celles qui ont au moins un outil).
    var zone = $('filtre-familles');
    var familles = [['tout', 'Tout']].concat(Object.keys(DL.familles).filter(function (f) {
      return DL.outils.some(function (o) { return o.famille === f; });
    }).map(function (f) { return [f, DL.familles[f]]; }));
    familles.forEach(function (f) {
      var b = DL.el('button', { type: 'button', classe: 'bouton', 'data-famille': f[0], 'aria-pressed': String(f[0] === 'tout') });
      b.innerHTML = DL.icone(ICONES_FAMILLES[f[0]]);
      b.appendChild(DL.el('span', { classe: 'libelle', texte: f[1] }));
      b.addEventListener('click', function () {
        familleActive = f[0];
        zone.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        filtrer();
      });
      zone.appendChild(b);
    });

    // Cartes : vignette rendue en direct à la seed fixe de l'outil.
    var grille = $('grille-outils');
    DL.outils.forEach(function (o) {
      var canvas = DL.el('canvas', { width: TAILLE_VIGNETTE, height: TAILLE_VIGNETTE, role: 'img', 'aria-label': 'Exemple généré par ' + o.nom });
      var li = DL.el('li', { 'data-id': o.id }, [
        DL.el('a', { classe: 'carte', href: '#/' + o.id }, [
          DL.el('div', { classe: 'carte-tete' }, [
            DL.el('span', { classe: 'carte-num', texte: o.numero || '' }),
            DL.el('span', { classe: 'etiquette', texte: DL.familles[o.famille] || o.famille })
          ]),
          DL.el('div', { classe: 'carte-vignette' }, [canvas]),
          DL.el('div', { classe: 'carte-corps' }, [
            DL.el('h2', { classe: 'carte-nom', texte: o.nom }),
            DL.el('p', { classe: 'carte-desc', texte: o.description }),
            DL.el('p', { classe: 'carte-libs', texte: o.libs.join(' · ') }),
            // Formats d'export : affichés en modes Liste et Tableau seulement.
            DL.el('p', { classe: 'carte-export', texte: o.vectoriel ? 'PNG · JPEG · SVG' : 'PNG · JPEG' })
          ])
        ])
      ]);
      grille.appendChild(li);
      observerVignette(canvas, o);
    });

    // Idées à venir : texte seul, pas de lien ni de fausse vignette.
    var liste = $('liste-idees');
    DL.prochainement.forEach(function (idee) {
      liste.appendChild(DL.el('li', {}, [DL.el('strong', { texte: idee[0] }), DL.el('span', { texte: idee[1] })]));
    });

    $('filtre-texte').addEventListener('input', filtrer);
    construireAffichages();
  }

  /* Modes d'affichage de l'accueil. Le balisage des cartes est le même partout : seul
     data-affichage change, et le CSS réorganise les blocs (pas de second rendu des vignettes).
     Le choix est mémorisé pour la prochaine visite. */
  // Modes d'affichage : [id, libellé, icône Carbon].
  var AFFICHAGES = [
    ['mosaique', 'Mosaïque', 'grid'],
    ['planche', 'Planche', 'thumbnail--2'],
    ['liste', 'Liste', 'list--boxes'],
    ['tableau', 'Tableau', 'data-table']
  ];

  function construireAffichages() {
    var zone = $('filtre-affichage');
    var actuel = DL.lire('dl:affichage', 'mosaique');
    if (!AFFICHAGES.some(function (a) { return a[0] === actuel; })) actuel = 'mosaique';
    AFFICHAGES.forEach(function (a) {
      var b = DL.el('button', { type: 'button', classe: 'bouton', 'data-affichage': a[0], 'aria-pressed': String(a[0] === actuel), title: a[1] });
      b.innerHTML = DL.icone(a[2]);
      b.appendChild(DL.el('span', { classe: 'libelle', texte: a[1] }));
      b.addEventListener('click', function () { appliquerAffichage(a[0]); });
      zone.appendChild(b);
    });
    appliquerAffichage(actuel);
  }

  function appliquerAffichage(mode) {
    var grille = $('grille-outils');
    var avant = grille.getAttribute('data-affichage');
    var changer = function () { grille.setAttribute('data-affichage', mode); };
    // Les vignettes volent vers la nouvelle disposition (mouvements.js) ; au premier affichage, rien.
    if (avant && avant !== mode && DL.mouvements.reorganiser) DL.mouvements.reorganiser(grille, changer);
    else changer();
    document.querySelector('.entete-tableau').classList.toggle('visible', mode === 'tableau');
    $('filtre-affichage').querySelectorAll('button').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-affichage') === mode));
    });
    DL.stocker('dl:affichage', mode);
  }
  $('barre-info').textContent = DL.outils.length + ' générateurs · hors ligne · ' + DL.prochainement.length + ' idées en attente';

  /* File des rendus de l'accueil (fond du jour, vignettes) : un à la fois, seulement quand ils
     approchent de l'écran. Contre le gel du chargement (mesuré : 0,7 à 3,9 s d'un bloc) :
     - la file ne s'ouvre qu'une fois l'accueil construit (ouvrirFile, appelée par construireAccueil) ;
     - on cède la main au navigateur avant chaque rendu (DL.ceder) : sans ça, les promesses
       s'enchaînent dans une seule tâche et rien ne s'affiche ni ne bouge jusqu'à la fin.
     Les vignettes passent d'abord par leur image précalculée (observerVignette) : la file ne sert
     qu'au fond du jour et aux vignettes périmées. */
  var ouvrirFile;
  var fileVignettes = new Promise(function (ok) { ouvrirFile = ok; });
  function enFile(rendu) {
    var tache = fileVignettes.then(DL.ceder).then(rendu);
    // Un rendu en échec ne bloque pas la file : l'appelant traite l'erreur sur la tâche rendue.
    fileVignettes = tache.catch(function () {});
    return tache;
  }
  var observateur = 'IntersectionObserver' in window ? new IntersectionObserver(function (entrees) {
    entrees.forEach(function (en) {
      if (!en.isIntersecting) return;
      observateur.unobserve(en.target);
      en.target._rendre();
    });
  }, { rootMargin: '300px' }) : null;

  /* Vignettes précalculées (scripts/generer-pages.js) : outils/img/v/<id>-<empreinte>.webp.
     L'empreinte résume ce qui fait l'image (réglages et palette par défaut, seed, code du render) :
     si l'outil a changé sans que le script soit relancé, le fichier n'existe pas et la vignette
     est calculée en direct, comme avant. Une image se décode hors du fil principal : l'accueil est
     complet dès son affichage, sans attendre la fin du titre ni les bibliothèques de dessin. */
  DL.empreinteVignette = function (outil) {
    var src = DL.etatVersQuery(DL.etatParDefaut(outil), outil) + '|' + TAILLE_VIGNETTE + '|' +
      outil.render.toString() + '|' + (outil.renduRepli ? outil.renduRepli.toString() : '');
    return outil.id + '-' + DL.hacher(src).toString(36) + DL.hacher(src + outil.id).toString(36);
  };

  function observerVignette(canvas, outil) {
    canvas._rendre = function () {
      var img = new Image();
      img.decoding = 'async';
      img.onload = function () {
        canvas.getContext('2d').drawImage(img, 0, 0, TAILLE_VIGNETTE, TAILLE_VIGNETTE);
        canvas._pret = true;
      };
      img.onerror = rendreEnDirect;
      img.src = 'outils/img/v/' + DL.empreinteVignette(outil) + '.webp';
    };
    function rendreEnDirect() {
      enFile(function () {
        var e = DL.etatParDefaut(outil);
        return DL.rendre(outil, e, TAILLE_VIGNETTE, TAILLE_VIGNETTE, {
          vers: function (c) { canvas.getContext('2d').drawImage(c, 0, 0, TAILLE_VIGNETTE, TAILLE_VIGNETTE); canvas._pret = true; }
        });
      }).catch(function (err) {
        console.error('Vignette ' + outil.id, err);
        canvas.setAttribute('aria-label', 'Vignette indisponible');
      });
    }
    if (observateur) observateur.observe(canvas); else canvas._rendre();
  }

  /* Visuel du jour : le fond de la bannière est un vrai rendu d'un outil, pas un décor.
     Un outil et une seed par jour (date locale), tirés d'une courte liste d'outils qui font de
     bons fonds larges et laissent le titre lisible. Le rendu reste déterministe : seule la seed
     vient de la date. La légende ouvre l'atelier sur exactement cette image (même seed, même format). */
  var VISUELS_DU_JOUR = ['aura', 'filament', 'terrain', 'warp', 'shibori', 'strate'];
  (function visuelDuJour() {
    var canvas = $('banniere-visuel'), legende = $('visuel-legende');
    if (!canvas || !legende) return;
    var dispo = VISUELS_DU_JOUR.map(function (id) { return DL.outils.find(function (o) { return o.id === id; }); }).filter(Boolean);
    if (!dispo.length) return;
    var d = new Date();
    var jour = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
    var outil = dispo[jour % dispo.length];
    var e = DL.etatParDefaut(outil);
    e.seed = 'jour' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
    e.format = { w: canvas.width, h: canvas.height };
    enFile(function () {
      return DL.rendre(outil, e, canvas.width, canvas.height, {
        vers: function (c) { canvas.getContext('2d').drawImage(c, 0, 0, canvas.width, canvas.height); }
      });
    }).then(function () {
      canvas.classList.add('pret');
      legende.href = '#/' + outil.id + '?' + DL.etatVersQuery(e, outil);
      legende.textContent = '';
      legende.appendChild(document.createTextNode('Fond du jour : '));
      legende.appendChild(DL.el('strong', { texte: outil.numero + ' ' + outil.nom }));
      legende.appendChild(document.createTextNode(', seed '));
      var seedJour = DL.el('span', { classe: 'visuel-seed', texte: e.seed });
      legende.appendChild(seedJour);
      legende.appendChild(document.createTextNode('. L’ouvrir dans l’atelier'));
      legende.insertAdjacentHTML('beforeend', DL.icone('arrow--right'));
      legende.hidden = false;
      if (DL.mouvements.dechiffrer) DL.mouvements.dechiffrer(seedJour, e.seed, 1.1);
    }).catch(function (err) { console.error('Visuel du jour', err); });
  })();

  // Filtre : famille + texte. Pertinence : nom qui commence par la requête > nom qui la contient
  // > description, famille ou bibliothèque qui la contient.
  // Minuscules sans accents : « degrade » trouve « Dégradé », « moire » trouve « Moiré ».
  function normaliser(t) {
    return String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  }

  function filtrer() {
    var q = normaliser($('filtre-texte').value.trim());
    var grille = $('grille-outils');
    var scores = DL.outils.map(function (o, i) {
      if (familleActive !== 'tout' && o.famille !== familleActive) return null;
      if (!q) return { o: o, s: 0, i: i };
      var nom = normaliser(o.nom);
      var texte = normaliser(o.description + ' ' + (DL.familles[o.famille] || '') + ' ' + o.libs.join(' ') + ' ' + o.numero);
      var s = nom.indexOf(q) === 0 ? 3 : nom.indexOf(q) > 0 ? 2 : texte.indexOf(q) >= 0 ? 1 : 0;
      return s ? { o: o, s: s, i: i } : null;
    }).filter(Boolean).sort(function (a, b) { return b.s - a.s || a.i - b.i; });

    var etatFlip = DL.mouvements.capturer ? DL.mouvements.capturer(grille.children) : null;
    var visibles = {};
    scores.forEach(function (x) { visibles[x.o.id] = true; });
    Array.prototype.forEach.call(grille.children, function (li) { li.hidden = !visibles[li.getAttribute('data-id')]; });
    // Réordonne selon la pertinence (ordre d'origine si pas de requête).
    scores.forEach(function (x) { grille.appendChild(grille.querySelector('[data-id="' + x.o.id + '"]')); });
    $('grille-vide').hidden = scores.length > 0;
    if (etatFlip) DL.mouvements.rejouer(etatFlip);
  }

  /* ---------- Autocomplétion du filtre ----------
     Pendant la frappe, on propose en grisé la suite du premier terme connu qui commence par
     le texte tapé : noms d'outils (dans l'ordre des numéros), puis genres, puis techniques.
     Tab ou Flèche droite (curseur en fin de champ) accepte ; sans suggestion, Tab garde son
     rôle normal (passer au champ suivant). */
  var suggestion = '';
  function termesConnus() {
    var vus = {}, liste = [];
    function ajouter(t) {
      var cle = normaliser(t);
      if (!cle || vus[cle]) return;
      vus[cle] = true;
      liste.push(t);
    }
    DL.outils.forEach(function (o) { ajouter(o.nom); });
    Object.keys(DL.familles).forEach(function (f) { ajouter(DL.familles[f]); });
    DL.outils.forEach(function (o) { o.libs.forEach(ajouter); });
    return liste;
  }
  var TERMES = null;

  function majSuggestion() {
    var champ = $('filtre-texte'), tape = champ.value;
    var q = normaliser(tape);
    TERMES = TERMES || termesConnus();
    suggestion = '';
    // Seulement si le curseur est en fin de texte et que le texte tient dans le champ :
    // sinon la suite grisée ne tomberait pas au bon endroit.
    if (q && champ.selectionStart === tape.length && champ.scrollWidth <= champ.clientWidth) {
      for (var i = 0; i < TERMES.length; i++) {
        if (normaliser(TERMES[i]).indexOf(q) === 0 && TERMES[i].length > tape.length) { suggestion = TERMES[i]; break; }
      }
    }
    var fantome = $('filtre-fantome');
    fantome.firstChild.textContent = suggestion ? tape : '';
    fantome.lastChild.textContent = suggestion ? suggestion.slice(tape.length) : '';
    $('filtre-touche').textContent = suggestion ? 'Tab' : 'Ctrl K';
    $('filtre-suggestion').textContent = suggestion ? 'Suggestion : ' + suggestion + ', Tab pour compléter' : '';
  }

  function accepterSuggestion() {
    if (!suggestion) return false;
    // On reprend le terme tel qu'il est écrit (casse et accents d'origine).
    $('filtre-texte').value = suggestion;
    filtrer();
    majSuggestion();
    return true;
  }

  (function () {
    var champ = $('filtre-texte');
    if (!champ) return;
    champ.addEventListener('input', majSuggestion);
    champ.addEventListener('blur', function () {
      suggestion = '';
      $('filtre-fantome').firstChild.textContent = '';
      $('filtre-fantome').lastChild.textContent = '';
      $('filtre-touche').textContent = 'Ctrl K';
    });
    champ.addEventListener('keydown', function (ev) {
      if ((ev.key === 'Tab' && !ev.shiftKey) || (ev.key === 'ArrowRight' && champ.selectionStart === champ.value.length)) {
        if (accepterSuggestion()) ev.preventDefault();
      }
    });
  })();

  /* ---------- Vue outil ---------- */
  var V = {
    outil: null, etat: null, controles: null, hist: null,
    verrous: [], rendu: false, sale: false, aEngager: false, jeton: 0,
    taille: { pw: 0, ph: 0 }
  };
  var etatsMemorises = {}; // dernier état de chaque outil pendant la session (retour depuis l'accueil)
  var historiques = {};    // historique de chaque outil pendant la session : survit à un aller-retour par l'accueil
  var verrousMemorises = {};

  /* Lancement « vivant » : ouvrir un outil depuis l'accueil (lien sans réglages) produit
     toujours une nouvelle composition.
     - 1er lancement de la session : réglages par défaut (soignés), seed neuve, palette tirée parmi
       celle de l'outil et les prédéfinies (une sur deux, celle de l'outil : son identité reste visible).
     - Lancements suivants : on garde les réglages et la palette choisis par l'utilisateur, seule la
       seed change : son travail n'est pas écrasé, et l'ancienne image reste dans l'historique.
     Un lien avec réglages (partagé, favori, retour navigateur) redonne toujours l'image exacte. */
  function etatDeLancement(outil) {
    var memo = etatsMemorises[outil.id];
    var e = memo ? DL.copierEtat(memo) : DL.etatParDefaut(outil);
    e.seed = DL.nouvelleSeed();
    if (!memo) {
      var r = DL.rngLibre();
      if (r.chance(0.5)) e.couleurs = DL.palettePour(r.pick(DL.palettesPredefinies).couleurs, outil.nbCouleurs);
    }
    return e;
  }

  function ouvrirOutil(outil, query) {
    var memeOutil = V.outil === outil;
    var lancement = !query;
    var etat = query ? DL.queryVersEtat(outil, query) : etatDeLancement(outil);
    if (memeOutil && V.etat && DL.memeEtat(etat, V.etat)) return;

    V.jeton++;
    retirerCalqueVol(); // vignette d'un vol précédent restée sur l'aperçu
    if (!memeOutil) {
      V.outil = outil;
      V.hist = historiques[outil.id] || (historiques[outil.id] = DL.creerHistorique(outil.id));
      V.verrous = verrousMemorises[outil.id] || (verrousMemorises[outil.id] = []);
      majHistoriqueUI();
      $('outil-num').textContent = outil.numero || '';
      $('outil-nom').textContent = outil.nom;
      $('outil-desc').textContent = outil.description;
      $('outil-desc').title = outil.description; // la barre coupe les descriptions longues
      // Barre d'options : ce qui compte pour qui exporte (vectoriel ou non, fichiers possibles).
      // Les techniques (p5.js, WebGL…) passent en fin de barre d'état, pour les curieux.
      $('outil-libs').textContent = outil.vectoriel ? 'Vectoriel · PNG, JPEG, SVG' : 'Image · PNG, JPEG';
      var libs = outil.libs.slice();
      if (outil.moteur === 'webgl' && !DL.webglDisponible()) libs.push('WebGL indisponible : rendu de repli 2D');
      V.techniques = libs.join(' · ');
      document.title = outil.nom + ' · DesignLab';
      if (DL.preparerDessin) DL.preparerDessin(outil); // avant les contrôles : la boîte de pinceaux s'y inscrit
      V.controles = DL.construireControles($('ctl-params'), outil, etat, surParam);
      $('c-transparent').disabled = !outil.fondTransparent;
      $('c-transparent').parentNode.title = outil.fondTransparent ? '' : 'Cet outil remplit toujours tout le cadre.';
      construirePalettesPredefinies();
    }
    V.etat = etat;
    etatsMemorises[outil.id] = DL.copierEtat(etat);
    synchroniserUI();
    dimensionner();
    majURL(); // la seed tirée apparaît aussi dans l'adresse : l'image reste partageable
    V.aEngager = true;
    if (lancement) V.reveler = true;
    demanderRendu();
  }

  // Met tous les champs du panneau à jour depuis V.etat.
  function synchroniserUI() {
    var e = V.etat, o = V.outil;
    V.controles.maj(e);
    $('seed').value = e.seed;
    $('c-transparent').checked = e.transparent && o.fondTransparent;
    construireNuancier();
    majFormatUI();
    majFavoriUI();
  }

  function etatChange(engager) {
    etatsMemorises[V.outil.id] = DL.copierEtat(V.etat);
    majURL();
    if (engager) V.aEngager = true;
    demanderRendu();
  }

  function surParam(cle, valeur, termine) {
    // Quitter l'atelier (bouton Précédent du navigateur) pendant qu'on tape dans un champ
    // texte déclenche son « change » après coup, quand il n'y a plus d'outil ouvert.
    if (!V.outil) return;
    var def = V.outil.params.find(function (d) { return d.cle === cle; });
    V.etat.params[cle] = DL.validerParam(def, valeur);
    V.controles.majVisibilite(V.etat.params);
    etatChange(termine);
  }

  // URL : replaceState (pas de nouvelle entrée d'historique navigateur à chaque réglage),
  // retardée pour ne pas écrire l'URL 60 fois par seconde pendant un glissement.
  var minuterieURL = 0;
  function majURL() {
    clearTimeout(minuterieURL);
    minuterieURL = setTimeout(function () {
      if (!V.outil) return;
      history.replaceState(null, '', '#/' + V.outil.id + '?' + DL.etatVersQuery(V.etat, V.outil));
    }, 150);
  }

  /* Taille de l'aperçu : on cadre le format choisi dans la place disponible, puis on rend
     à la résolution d'affichage (plafonnée) ; l'export, lui, re-rend à la taille réelle. */
  function dimensionner() {
    if (!V.outil) return;
    var scene = $('scene'), cadre = $('scene-cadre'), canvas = $('apercu');
    var st = getComputedStyle(scene);
    var pad = parseFloat(st.paddingLeft) + parseFloat(st.paddingRight);
    var bord = 2 * (parseFloat(getComputedStyle(cadre).borderLeftWidth) || 0);
    var mobile = window.matchMedia('(max-width: 900px)').matches;
    var dispoW = Math.max(120, scene.clientWidth - pad - bord - 8);
    // Ordinateur : le plan de travail a une hauteur fixe (grille de l'atelier), l'image s'y cadre.
    // Écran étroit : la page défile, on vise une part de la hauteur de fenêtre.
    var padV = parseFloat(st.paddingTop) + parseFloat(st.paddingBottom);
    var dispoH = mobile
      ? Math.max(120, window.innerHeight * 0.7 - pad - bord)
      : Math.max(120, scene.clientHeight - padV - bord - 8);
    var fw = V.etat.format.w, fh = V.etat.format.h;
    var echelle = Math.min(dispoW / fw, dispoH / fh);
    var cssW = Math.floor(fw * echelle), cssH = Math.floor(fh * echelle);
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var k = Math.min(APERCU_MAX / Math.max(fw, fh), echelle * dpr);
    V.taille = { pw: Math.max(1, Math.round(fw * k)), ph: Math.max(1, Math.round(fh * k)) };
  }

  // Rendu de l'aperçu, coalescé sur requestAnimationFrame : pendant un glissement de slider,
  // au plus un rendu par image, et jamais deux rendus en parallèle.
  var rafEnAttente = false;
  function demanderRendu() {
    if (V.retenu) { V.renduDiffere = true; return; }
    if (rafEnAttente) return;
    rafEnAttente = true;
    // Repli setTimeout : requestAnimationFrame est suspendu dans un onglet masqué.
    var fait = false;
    var go = function () { if (fait) return; fait = true; rafEnAttente = false; rendreApercu(); };
    requestAnimationFrame(go);
    setTimeout(go, 100);
  }

  async function rendreApercu() {
    if (!V.outil) return;
    if (V.rendu) { V.sale = true; return; }
    V.rendu = true;
    var jeton = V.jeton;
    try {
      do {
        V.sale = false;
        var e = DL.copierEtat(V.etat), t0 = performance.now();
        var pw = V.taille.pw, ph = V.taille.ph;
        await DL.rendre(V.outil, e, pw, ph, {
          vers: function (c) {
            if (jeton !== V.jeton) return;
            var cv = $('apercu');
            if (V.tirage) {
              V.tirage = false;
              if (DL.mouvements.tirage && DL.mouvements.tirage(cv)) { V.fondu = false; V.reveler = false; }
            }
            if (V.fondu) { V.fondu = false; V.reveler = false; fonduDepuis(cv); }
            if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
            var ctx = cv.getContext('2d');
            ctx.clearRect(0, 0, pw, ph);
            ctx.drawImage(c, 0, 0);
          }
        });
        if (jeton !== V.jeton) return;
        majZones(e, pw, ph);
        if (DL.dessinRendu) DL.dessinRendu();
        // Révélation au lancement : on relance l'animation CSS (retrait, reflow, ajout).
        if (V.reveler) {
          V.reveler = false;
          var cadre = $('scene-cadre');
          cadre.classList.remove('revele');
          void cadre.offsetWidth;
          cadre.classList.add('revele');
        }
        $('apercu').setAttribute('aria-label', V.outil.nom + ', seed ' + e.seed + ', format ' + e.format.w + ' × ' + e.format.h);
        $('scene-etat').textContent = 'Aperçu ' + pw + ' × ' + ph + ' · ' + Math.round(performance.now() - t0) + ' ms · export ' + e.format.w + ' × ' + e.format.h + (V.zones.length ? ' · clique une coupure pour modifier son texte' : '') + (V.outil.dessin ? " · dessine sur l'image" : '') + (V.techniques ? ' · ' + V.techniques : '');
      } while (V.sale);
      if (V.aEngager) { V.aEngager = false; engager(); }
    } catch (err) {
      console.error(err);
      // Message lisible avec une action ; le détail technique reste dans la console.
      $('scene-etat').textContent = "L'image n'a pas pu être calculée avec ces réglages. Régénère (Espace) ou reviens en arrière (Z).";
    } finally {
      V.rendu = false;
    }
  }

  /* ---------- Retouche sur l'image ----------
     Un outil peut déclarer zones(ctx, w, h, params, rng, palette) : des polygones de l'aperçu,
     chacun avec un titre et la liste des params texte qu'il montre (News : une zone par
     coupure). Survoler une zone l'entoure, cliquer ouvre une fenêtre pour réécrire ces textes.
     L'image suit la saisie ; valider garde, annuler (croix, Échap) remet les textes d'avant.
     Au clavier, les mêmes champs sont dans le panneau Réglages. */
  V.zones = [];
  var ctxMesure = null;   // contexte hors écran : les zones mesurent du texte, elles ne dessinent pas
  var retouche = null;    // { avant: textes à l'ouverture } tant que la fenêtre est ouverte

  function majZones(e, pw, ph) {
    V.zones = [];
    if (V.outil.zones) {
      if (!ctxMesure) ctxMesure = document.createElement('canvas').getContext('2d');
      V.zones = V.outil.zones(ctxMesure, pw, ph, e.params, DL.creerRng(e.seed), DL.objetPalette(e.couleurs, e.transparent && V.outil.fondTransparent)) || [];
    }
    $('apercu-zones').setAttribute('viewBox', '0 0 ' + pw + ' ' + ph);
    survolerZone(null);
  }

  // Zone sous le pointeur : la dernière de la liste gagne, c'est celle du dessus de la pile.
  function zoneSous(ev) {
    var cv = $('apercu'), r = cv.getBoundingClientRect();
    if (!V.outil || !V.zones.length || !r.width || !r.height) return null;
    var x = (ev.clientX - r.left) * cv.width / r.width, y = (ev.clientY - r.top) * cv.height / r.height;
    for (var i = V.zones.length - 1; i >= 0; i--) {
      var pts = V.zones[i].points, dedans = false;
      for (var a = 0, b = pts.length - 1; a < pts.length; b = a++) {
        if ((pts[a][1] > y) !== (pts[b][1] > y) && x < (pts[b][0] - pts[a][0]) * (y - pts[a][1]) / (pts[b][1] - pts[a][1]) + pts[a][0]) dedans = !dedans;
      }
      if (dedans) return V.zones[i];
    }
    return null;
  }

  function survolerZone(zone) {
    var cv = $('apercu'), contour = $('apercu-zone');
    contour.toggleAttribute('hidden', !zone); // élément SVG : pas de propriété .hidden
    cv.style.cursor = zone ? 'pointer' : '';
    cv.title = zone ? 'Modifier le texte : ' + zone.titre : '';
    if (zone) contour.setAttribute('points', zone.points.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' '));
  }

  function ouvrirRetouche(zone) {
    var dlg = $('dlg-retouche'), champs = $('retouche-champs'), dernier = null;
    if (!dlg.showModal) return;
    retouche = { avant: {} };
    $('retouche-titre').textContent = zone.titre;
    champs.textContent = '';
    zone.champs.forEach(function (cle) {
      var def = V.outil.params.find(function (d) { return d.cle === cle; });
      if (!def) return;
      retouche.avant[cle] = V.etat.params[cle];
      var id = 'retouche-' + cle;
      var champ = def.lignes
        ? DL.el('textarea', { id: id, rows: 7, maxlength: def.max || 40, spellcheck: 'false', autocomplete: 'off' })
        : DL.el('input', { type: 'text', id: id, maxlength: def.max || 40, spellcheck: 'false', autocomplete: 'off' });
      champ.value = V.etat.params[cle];
      // Aperçu en direct, sans entrée d'historique : elle est créée à la validation.
      champ.addEventListener('input', function () {
        surParam(cle, champ.value, false);
        V.controles.maj(V.etat);
      });
      champs.appendChild(DL.el('div', { classe: 'ctl' }, [DL.el('label', { classe: 'ctl-entete', for: id, texte: def.label }), champ]));
      dernier = champ;
    });
    if (!dernier) { retouche = null; return; }
    survolerZone(null);
    dlg.returnValue = '';
    dlg.showModal();
    placerRetouche();
    dernier.focus(); // le paragraphe : c'est lui qu'on vient réécrire
  }

  /* Ordinateur : la fenêtre se range dans le coin bas droit du plan de travail, pour cacher
     le moins possible l'image qu'on modifie. Écran étroit : centrée (position native). */
  function placerRetouche() {
    var dlg = $('dlg-retouche'), st = dlg.style;
    st.margin = st.left = st.top = st.right = st.bottom = '';
    if (window.matchMedia('(max-width: 900px)').matches) return;
    var s = $('scene').getBoundingClientRect(), l = dlg.offsetWidth, ht = dlg.offsetHeight;
    st.margin = '0';
    st.right = st.bottom = 'auto';
    st.left = DL.clamp(s.right - l - 16, 8, Math.max(8, window.innerWidth - l - 8)) + 'px';
    st.top = DL.clamp(s.bottom - ht - 16, 8, Math.max(8, window.innerHeight - ht - 8)) + 'px';
  }

  (function () {
    var cv = $('apercu'), dlg = $('dlg-retouche');
    cv.addEventListener('mousemove', function (ev) { survolerZone(zoneSous(ev)); });
    cv.addEventListener('mouseleave', function () { survolerZone(null); });
    cv.addEventListener('click', function (ev) {
      var zone = zoneSous(ev);
      if (zone) ouvrirRetouche(zone);
    });
    $('retouche-annuler').addEventListener('click', function () { dlg.close('annuler'); });
    // Ctrl/Cmd + Entrée valide depuis le paragraphe (Entrée seule y fait un retour à la ligne).
    dlg.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); dlg.close('valider'); }
    });
    // Toute fermeture passe ici : coche (« valider »), croix, Échap.
    dlg.addEventListener('close', function () {
      var r = retouche;
      retouche = null;
      if (!r || !V.outil) return;
      var change = Object.keys(r.avant).some(function (k) { return V.etat.params[k] !== r.avant[k]; });
      if (!change) return;
      if (dlg.returnValue !== 'valider') {
        Object.keys(r.avant).forEach(function (k) { V.etat.params[k] = r.avant[k]; });
        V.controles.maj(V.etat);
      }
      etatChange(dlg.returnValue === 'valider');
    });
    // Changement de page pendant la retouche (bouton Précédent) : on ferme sans rien remettre.
    window.addEventListener('hashchange', function () {
      if (dlg.open) { retouche = null; dlg.close(); }
    });
  })();

  // Petite copie de l'aperçu pour l'historique et les favoris.
  function vignetteApercu() {
    var src = $('apercu'), c = document.createElement('canvas');
    var k = VIGNETTE_HISTO / Math.max(src.width, src.height);
    c.width = Math.max(1, Math.round(src.width * k));
    c.height = Math.max(1, Math.round(src.height * k));
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return V.etat.transparent ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.8);
  }

  function engager() {
    if (V.hist.pousser(V.etat, vignetteApercu())) majHistoriqueUI();
    majFavoriUI();
  }

  function majHistoriqueUI() {
    var ol = $('historique');
    ol.textContent = '';
    var entrees = V.hist.entrees(), cur = V.hist.curseur();
    // Plus récent en premier.
    for (var i = entrees.length - 1; i >= 0; i--) {
      (function (i) {
        var en = entrees[i];
        var b = DL.el('button', { type: 'button', classe: 'vignette', 'aria-label': 'Génération ' + (i + 1) + ', seed ' + en.etat.seed, 'aria-current': String(i === cur) }, [
          DL.el('img', { src: en.vignette, alt: '' })
        ]);
        b.addEventListener('click', function () { restaurer(V.hist.aller(i)); });
        ol.appendChild(DL.el('li', {}, [b]));
      })(i);
    }
  }

  function majFavoriUI() {
    var fav = V.hist.estFavori(V.etat);
    // Étoile pleine quand l'image est en favori, sur tous les boutons « Favori » (rail et panneau).
    document.querySelectorAll('#vue-outil [data-action="favori"]').forEach(function (b) {
      if (b.getAttribute('aria-pressed') === String(fav) && b._iconeFaite) return;
      b._iconeFaite = true;
      b.setAttribute('aria-pressed', String(fav));
      var place = b.querySelector('.favori-icone') || b;
      var ancienne = place.querySelector('.icone');
      if (ancienne) ancienne.remove();
      place.insertAdjacentHTML('afterbegin', DL.icone(fav ? 'star--filled' : 'star'));
    });
    var ol = $('favoris');
    ol.textContent = '';
    V.hist.favoris().forEach(function (f) {
      var b2 = DL.el('button', { type: 'button', classe: 'vignette', 'aria-label': 'Favori, seed ' + f.etat.seed }, [DL.el('img', { src: f.vignette, alt: '' })]);
      b2.addEventListener('click', function () {
        // Copie validée : un favori enregistré avant une évolution de l'outil reste lisible.
        restaurer(DL.queryVersEtat(V.outil, f.cle), true);
      });
      var x = DL.el('button', { type: 'button', classe: 'retirer', 'aria-label': 'Retirer ce favori', texte: '×' });
      x.addEventListener('click', function () { V.hist.retirerFavori(f.cle); majFavoriUI(); });
      ol.appendChild(DL.el('li', {}, [b2, x]));
    });
    $('favoris-vide').hidden = V.hist.favoris().length > 0;
  }

  function restaurer(etat, engagerApres) {
    if (!etat) return;
    var formatAvant = V.etat.format.w + 'x' + V.etat.format.h;
    V.etat = etat;
    synchroniserUI();
    if (formatAvant !== etat.format.w + 'x' + etat.format.h) dimensionner();
    etatChange(!!engagerApres);
    majHistoriqueUI();
  }

  /* ---------- Actions ---------- */
  // Animations des tirages (mouvements.js) : la mosaïque part au prochain rendu de l'aperçu,
  // la seed se déchiffre, les nuances qui changent roulent. Sans GSAP : rien, comme avant.
  function animerSeed() { if (DL.mouvements.dechiffrer) DL.mouvements.dechiffrer($('seed'), V.etat.seed); }
  function animerPalette(avant, mode) {
    var f = DL.mouvements[mode];
    if (f) f($('nuancier'), avant, V.etat.couleurs, V.verrous);
  }
  function regenerer() {
    V.etat.seed = DL.nouvelleSeed();
    $('seed').value = V.etat.seed;
    V.tirage = true;
    animerSeed();
    etatChange(true);
  }
  function paletteHasard() {
    var avant = V.etat.couleurs.slice();
    V.etat.couleurs = DL.paletteAuHasard(V.outil.nbCouleurs, V.etat.couleurs, V.verrous);
    construireNuancier();
    animerPalette(avant, 'rouler');
    etatChange(true);
  }
  function toutHasard() {
    var avant = V.etat.couleurs.slice();
    V.etat.params = DL.paramsAuHasard(V.outil, V.etat.params);
    V.etat.couleurs = DL.paletteAuHasard(V.outil.nbCouleurs, V.etat.couleurs, V.verrous);
    V.etat.seed = DL.nouvelleSeed();
    synchroniserUI();
    V.tirage = true;
    animerSeed();
    animerPalette(avant, 'rouler');
    etatChange(true);
  }
  function precedent() {
    var cur = V.hist.curseur();
    if (cur > 0) restaurer(V.hist.aller(cur - 1));
  }
  function basculerFavori() {
    V.hist.basculerFavori(V.etat, vignetteApercu());
    majFavoriUI();
  }

  // Une même action peut avoir plusieurs boutons (rail, barre d'options, panneau) : data-action les relie.
  var ACTIONS = {
    regenerer: regenerer,
    palette: paletteHasard,
    hasard: toutHasard,
    precedent: precedent,
    favori: basculerFavori,
    'export': function () { DL.ouvrirExport(); }
  };
  document.querySelectorAll('#vue-outil [data-action]').forEach(function (b) {
    var action = ACTIONS[b.getAttribute('data-action')];
    if (action) b.addEventListener('click', action);
  });
  $('b-inverser').addEventListener('click', function () {
    var avant = V.etat.couleurs.slice();
    V.etat.couleurs = DL.inverserPalette(V.etat.couleurs);
    construireNuancier();
    animerPalette(avant, 'retourner');
    etatChange(true);
  });
  $('c-transparent').addEventListener('change', function () {
    V.etat.transparent = this.checked && V.outil.fondTransparent;
    etatChange(true);
  });

  // Seed saisie : appliquée à la validation (Entrée ou perte du focus).
  $('seed').addEventListener('change', function () {
    V.etat.seed = DL.nettoyerSeed(this.value);
    this.value = V.etat.seed;
    etatChange(true);
  });

  // Copie : API Clipboard si disponible, sinon sélection + execCommand (navigateurs anciens).
  function copier(texte, bouton) {
    var fini = function () {
      var avant = bouton.textContent;
      bouton.textContent = 'Copié';
      setTimeout(function () { bouton.textContent = avant; }, 1200);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(texte).then(fini, function () { copierRepli(texte); fini(); });
    } else { copierRepli(texte); fini(); }
  }
  function copierRepli(texte) {
    var t = DL.el('textarea', {});
    t.value = texte;
    document.body.appendChild(t);
    t.select();
    try { document.execCommand('copy'); } catch (e) { /* rien de plus à tenter */ }
    t.remove();
  }
  $('b-copier-seed').addEventListener('click', function () { copier(V.etat.seed, this); });
  $('b-copier-lien').addEventListener('click', function () {
    var base = location.href.split('#')[0];
    copier(base + '#/' + V.outil.id + '?' + DL.etatVersQuery(V.etat, V.outil), this);
  });

  /* ---------- Palette ---------- */
  function construireNuancier() {
    var zone = $('nuancier'), o = V.outil;
    zone.textContent = '';
    // Pas de colonnes calculées ici : le CSS (.nuancier) fixe six colonnes, le maximum de couleurs,
    // pour qu'une nuance ait la même taille dans tous les outils.
    V.etat.couleurs.forEach(function (c, i) {
      var role = i === 0 ? 'Fond' : 'Encre ' + i;
      var input = DL.el('input', { type: 'color', value: c.toLowerCase(), 'aria-label': role + ', ' + c });
      input.addEventListener('input', function () {
        V.etat.couleurs[i] = input.value.toUpperCase();
        input.setAttribute('aria-label', role + ', ' + V.etat.couleurs[i]);
        etatChange(false);
      });
      input.addEventListener('change', function () { etatChange(true); });
      var verrou = DL.el('button', { type: 'button', classe: 'bouton bouton-petit', 'aria-pressed': String(!!V.verrous[i]), 'aria-label': 'Verrouiller ' + role.toLowerCase() + ' pendant les tirages', texte: V.verrous[i] ? 'Fixe' : 'Libre' });
      verrou.addEventListener('click', function () {
        V.verrous[i] = !V.verrous[i];
        verrou.setAttribute('aria-pressed', String(V.verrous[i]));
        verrou.textContent = V.verrous[i] ? 'Fixe' : 'Libre';
      });
      zone.appendChild(DL.el('div', { classe: 'nuance' }, [input, DL.el('span', { classe: 'nuance-role', texte: i === 0 ? 'Fond' : String(i) }), verrou]));
    });
  }

  function construirePalettesPredefinies() {
    var s = $('s-palettes');
    s.textContent = '';
    s.appendChild(DL.el('option', { value: '', texte: 'Choisir une palette…' }));
    DL.palettesPredefinies.forEach(function (p, i) { s.appendChild(DL.el('option', { value: i, texte: p.nom })); });
  }
  $('s-palettes').addEventListener('change', function () {
    if (this.value === '') return;
    var nouvelle = DL.palettePour(DL.palettesPredefinies[+this.value].couleurs, V.outil.nbCouleurs);
    // Les couleurs verrouillées restent en place, comme pour un tirage.
    V.etat.couleurs = nouvelle.map(function (c, i) { return V.verrous[i] ? V.etat.couleurs[i] : c; });
    this.value = '';
    construireNuancier();
    etatChange(true);
  });

  /* ---------- Format ---------- */
  (function () {
    var s = $('s-format');
    // Un groupe de liste par usage (Carré, Réseaux, Impression, Écran), dans l'ordre de DL.formats.
    var groupes = {};
    DL.formats.forEach(function (f) {
      if (!groupes[f.groupe]) { groupes[f.groupe] = DL.el('optgroup', { label: f.groupe }); s.appendChild(groupes[f.groupe]); }
      groupes[f.groupe].appendChild(DL.el('option', { value: f.id, texte: f.label }));
    });
    s.appendChild(DL.el('option', { value: 'perso', texte: 'Personnalisé…' }));
  })();

  function majFormatUI() {
    var f = V.etat.format;
    var connu = DL.formats.find(function (x) { return x.w === f.w && x.h === f.h; });
    $('s-format').value = connu ? connu.id : 'perso';
    $('format-perso').hidden = !!connu;
    $('perso-w').value = f.w;
    $('perso-h').value = f.h;
    $('format-valeur').textContent = f.w + ' × ' + f.h;
    var alerte = DL.alerteTaille(f.w, f.h);
    $('format-alerte').hidden = !alerte;
    $('format-alerte').textContent = alerte;
  }
  function appliquerFormat(w, h) {
    w = DL.clamp(Math.round(w) || 1000, 16, DL.TAILLE_MAX);
    h = DL.clamp(Math.round(h) || 1000, 16, DL.TAILLE_MAX);
    V.etat.format = { w: w, h: h };
    majFormatUI();
    dimensionner();
    etatChange(true);
  }
  $('s-format').addEventListener('change', function () {
    if (this.value === 'perso') { $('format-perso').hidden = false; $('perso-w').focus(); return; }
    var f = DL.formats.find(function (x) { return x.id === this.value; }, this);
    appliquerFormat(f.w, f.h);
  });
  $('b-perso').addEventListener('click', function () { appliquerFormat(+$('perso-w').value, +$('perso-h').value); });
  ['perso-w', 'perso-h'].forEach(function (id) {
    $(id).addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); $('b-perso').click(); } });
  });

  var minuterieTaille = 0;
  window.addEventListener('resize', function () {
    clearTimeout(minuterieTaille);
    minuterieTaille = setTimeout(function () {
      if (!V.outil || $('vue-outil').hidden) return;
      var avant = V.taille.pw + 'x' + V.taille.ph;
      dimensionner();
      if (avant !== V.taille.pw + 'x' + V.taille.ph) demanderRendu();
    }, 150);
  });

  DL.initExport(function () { return V.outil ? { outil: V.outil, etat: V.etat } : null; });

  /* Dessin à la main sur l'aperçu (Girih) : dessin.js gère le geste, l'atelier range le trait
     dans le param comme n'importe quel réglage (URL, historique, favoris). */
  DL.initDessin({
    outil: function () { return V.outil; },
    etat: function () { return V.etat; },
    taille: function () { return V.taille; },
    changer: function (valeur, termine) {
      var def = V.outil && V.outil.params.find(function (d) { return d.type === 'dessin'; });
      if (!def) return;
      V.etat.params[def.cle] = DL.validerParam(def, valeur);
      V.controles.maj(V.etat);
      etatChange(termine);
    },
    statut: function (texte) { $('scene-etat').textContent = texte; }
  });

  /* ---------- Image glissée ou collée ----------
     Pour un outil qui a un réglage d'image (Stipple) : un fichier lâché n'importe où dans
     l'atelier, ou collé avec Ctrl+V, devient le sujet. Sans ce réglage, on n'intercepte rien.
     Le dépôt couvre tout l'atelier : un fichier lâché à côté du plan de travail ferait sinon
     quitter la page pour afficher l'image. */
  (function () {
    var vue = $('vue-outil'), scene = $('scene');
    function premiereImage(fichiers) {
      return Array.prototype.find.call(fichiers || [], function (f) { return /^image\//.test(f.type); }) || null;
    }
    function accepte(ev) {
      return !!(V.outil && V.controles && V.controles.importerImage && ev.dataTransfer &&
        Array.prototype.indexOf.call(ev.dataTransfer.types || [], 'Files') >= 0);
    }
    vue.addEventListener('dragover', function (ev) {
      if (!accepte(ev)) return;
      ev.preventDefault();
      ev.dataTransfer.dropEffect = 'copy';
      scene.classList.add('depot');
    });
    vue.addEventListener('dragleave', function (ev) {
      if (!ev.relatedTarget || !vue.contains(ev.relatedTarget)) scene.classList.remove('depot');
    });
    vue.addEventListener('drop', function (ev) {
      scene.classList.remove('depot');
      if (!accepte(ev)) return;
      ev.preventDefault();
      var f = premiereImage(ev.dataTransfer.files);
      if (f) V.controles.importerImage(f);
    });
    document.addEventListener('paste', function (ev) {
      if (!V.outil || vue.hidden || !V.controles || !V.controles.importerImage || estChampTexte(ev.target)) return;
      var f = premiereImage(ev.clipboardData && ev.clipboardData.files);
      if (!f) return;
      ev.preventDefault();
      V.controles.importerImage(f);
    });
  })();

  /* ---------- Morphing vignette ↔ atelier (View Transitions) ----------
     Un clic sur une vignette : l'image grandit et se pose exactement sur le plan de travail
     pendant que l'atelier s'assemble autour ; au retour, l'aperçu redevient sa vignette.
     Même document (routage par hash) : document.startViewTransition, sans fetch ni module,
     compatible file://. Sans l'API (Firefox ancien) ou sous mouvement réduit : changement
     de vue instantané, comme avant. La vignette cliquée est posée dans l'aperçu le temps du
     vol, puis la composition neuve de l'outil (lancement vivant, nouvelle seed) arrive en fondu. */
  var NOM_VOL = 'dl-visuel';
  var sourceVol = null;       // canvas de la vignette cliquée
  var defilementAccueil = 0;  // position de l'accueil, rendue au retour
  document.addEventListener('click', function (ev) {
    var carte = ev.target.closest && ev.target.closest('a.carte');
    if (!carte || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button !== 0) { sourceVol = null; return; }
    var cv = carte.querySelector('canvas');
    sourceVol = cv && cv._pret ? cv : null;
  }, true);

  // Volontairement actif même sous prefers-reduced-motion, comme le fond de la bannière :
  // le mouvement fait partie du site. Seule condition : que le navigateur ait l'API.
  function morphingPossible() {
    return typeof document.startViewTransition === 'function';
  }

  // Calque posé sur l'aperçu, à sa taille, avec une image recadrée comme le format (« cover »).
  function calqueSur(cv, src) {
    var calque = document.createElement('canvas');
    calque.width = cv.width; calque.height = cv.height;
    var k = Math.max(cv.width / src.width, cv.height / src.height);
    var w = src.width * k, h = src.height * k;
    calque.getContext('2d').drawImage(src, (cv.width - w) / 2, (cv.height - h) / 2, w, h);
    calque.className = 'apercu-fondu';
    calque.setAttribute('aria-hidden', 'true');
    calque.style.width = cv.style.width; calque.style.height = cv.style.height;
    cv.parentNode.appendChild(calque);
    return calque;
  }

  function effacerCalque(calque) {
    if (!calque.animate) { calque.remove(); return; }
    calque.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'forwards' })
      .finished.then(function () { calque.remove(); }, function () { calque.remove(); });
  }

  function retirerCalqueVol() {
    if (V.calqueVol) { V.calqueVol.remove(); V.calqueVol = null; }
  }

  /* Pose la vignette sur l'aperçu pour le vol. Elle va dans un calque, jamais dans l'aperçu : une
     vignette lue depuis un fichier « salit » le canvas en file:// (origine opaque), et un aperçu sali
     ne pourrait plus fournir les miniatures de l'historique (toDataURL refusé). Le calque, jamais relu,
     s'efface ensuite au-dessus du vrai rendu (V.fondu). */
  function poserVignette(src) {
    var cv = $('apercu'), pw = V.taille.pw, ph = V.taille.ph;
    if (!pw || !ph) return;
    retirerCalqueVol();
    cv.width = pw; cv.height = ph;
    V.calqueVol = calqueSur(cv, src);
  }

  // Copie l'image affichée dans un calque posé dessus, qui s'efface pendant que le vrai rendu
  // se dessine dessous : un fondu enchaîné, jamais un instant de vide.
  function fonduDepuis(cv) {
    if (V.calqueVol) { effacerCalque(V.calqueVol); V.calqueVol = null; return; }
    if (!cv.width || !cv.height) return;
    effacerCalque(calqueSur(cv, cv));
  }

  function nommer(el, nom) { if (el) el.style.viewTransitionName = nom || ''; }

  /* ---------- Routeur ---------- */
  function router() {
    var h = location.hash.replace(/^#\/?/, '');
    var id = h.split('?')[0];
    var versOutil = !!(id && DL.parId[id]);
    var depuisAccueil = !$('vue-accueil').hidden;
    var depuisOutil = !$('vue-outil').hidden && V.outil;
    var src = sourceVol;
    sourceVol = null;

    // Accueil → atelier, depuis une vignette dessinée.
    if (versOutil && depuisAccueil && src && morphingPossible()) {
      defilementAccueil = window.scrollY;
      nommer(src, NOM_VOL);
      V.retenu = true;
      var t = document.startViewTransition(function () {
        nommer(src, '');
        changerVue();
        poserVignette(src);
        V.fondu = true;
        nommer($('scene-cadre'), NOM_VOL);
      });
      t.finished.finally(function () {
        nommer($('scene-cadre'), '');
        V.retenu = false;
        if (V.renduDiffere) { V.renduDiffere = false; demanderRendu(); }
      });
      return;
    }
    // Atelier → accueil : l'aperçu redevient la vignette de son outil.
    if (!versOutil && depuisOutil && morphingPossible()) {
      var li = document.querySelector('#grille-outils li[data-id="' + V.outil.id + '"] canvas');
      nommer($('scene-cadre'), NOM_VOL);
      var retour = document.startViewTransition(function () {
        nommer($('scene-cadre'), '');
        changerVue();
        window.scrollTo(0, defilementAccueil);
        var cible = li && li.offsetParent ? li : null;
        nommer(cible, NOM_VOL);
        retour.cible = cible;
      });
      retour.finished.finally(function () { nommer(retour.cible, ''); });
      return;
    }
    if (versOutil && depuisAccueil) defilementAccueil = window.scrollY;
    changerVue();
    if (!versOutil && depuisOutil) window.scrollTo(0, defilementAccueil);
  }

  function changerVue() {
    var h = location.hash.replace(/^#\/?/, '');
    var i = h.indexOf('?');
    var id = i >= 0 ? h.slice(0, i) : h;
    var query = i >= 0 ? h.slice(i + 1) : '';
    var outil = id && DL.parId[id];
    var dlg = $('dlg-export');
    if (dlg.open) dlg.close();

    if (outil) {
      var dejaOuvert = !$('vue-outil').hidden;
      $('vue-accueil').hidden = true;
      $('vue-outil').hidden = false;
      ouvrirOutil(outil, query);
      if (!dejaOuvert) {
        window.scrollTo(0, 0);
        $('outil-nom').setAttribute('tabindex', '-1');
        $('outil-nom').focus({ preventScroll: true });
      }
    } else {
      // Lien inconnu : on revient à l'accueil plutôt que d'afficher une page vide.
      if (id) history.replaceState(null, '', '#/');
      V.jeton++;
      V.outil = null;
      retirerCalqueVol();
      document.title = 'DesignLab · ' + DL.outils.length + ' générateurs visuels, par gappy';
      $('vue-outil').hidden = true;
      $('vue-accueil').hidden = false;
      construireAccueil();
    }
  }
  window.addEventListener('hashchange', router);

  /* ---------- Raccourcis ---------- */
  function estChampTexte(t) {
    if (!t || !t.tagName) return false;
    if (t.isContentEditable || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return true;
    if (t.tagName === 'INPUT') return ['range', 'checkbox', 'radio', 'color', 'button'].indexOf(t.type) < 0;
    return false;
  }

  document.addEventListener('keydown', function (ev) {
    // Ctrl/Cmd+K : filtre de l'accueil, depuis n'importe où.
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
      ev.preventDefault();
      if (location.hash.replace(/^#\/?/, '') !== '') location.hash = '#/';
      setTimeout(function () { $('filtre-texte').focus(); $('filtre-texte').select(); }, 0);
      return;
    }
    if ($('dlg-export').open || $('dlg-retouche').open) return; // les modales gèrent Échap nativement
    var t = ev.target;

    if (ev.key === 'Escape') {
      if (t === $('filtre-texte') && t.value) { t.value = ''; filtrer(); majSuggestion(); return; }
      if (V.outil) { location.hash = '#/'; }
      return;
    }
    if (!V.outil || ev.altKey || estChampTexte(t)) return;
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') { ev.preventDefault(); precedent(); allumerRaccourci('z'); return; }
    if (ev.ctrlKey || ev.metaKey) return;

    // Espace sur un bouton, une case ou un radio garde son rôle natif (activer l'élément).
    if (ev.key === ' ' && t.tagName !== 'INPUT' && (t.tagName === 'BUTTON' || t.tagName === 'A' || t.tagName === 'SUMMARY')) return;
    if (ev.key === ' ' && t.tagName === 'INPUT' && t.type !== 'range') return;

    // Outil à dessiner : 1 à 9 choisissent un pinceau.
    if (V.outil.dessin && /^[1-9]$/.test(ev.key) && DL.choisirPinceau(+ev.key - 1)) return;

    switch (ev.key.toLowerCase()) {
      case ' ': ev.preventDefault(); regenerer(); break;
      case 'p': paletteHasard(); break;
      case 'r': toutHasard(); break;
      case 'e': DL.ouvrirExport(); break;
      case 'z': precedent(); break;
      case 'f': basculerFavori(); break;
      default: return;
    }
    allumerRaccourci(ev.key.toLowerCase());
  });

  // Retour visuel : le bouton du rail correspondant au raccourci utilisé s'allume un instant,
  // ce qui apprend les touches sans avoir à lire de liste.
  function allumerRaccourci(touche) {
    var ligne = document.querySelector('.rail [data-touche="' + touche + '"]');
    if (!ligne) return;
    ligne.classList.add('actif');
    clearTimeout(ligne._minuterie);
    ligne._minuterie = setTimeout(function () { ligne.classList.remove('actif'); }, 260);
  }

  router();
})();
