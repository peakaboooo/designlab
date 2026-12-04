/* DesignLab : génère les pages statiques lisibles sans JavaScript (moteurs de recherche, agents IA).
   Les outils sont des routes #/<id> d'une seule page : un robot qui ne lance pas le JavaScript n'y voit
   rien, et aucun moteur n'indexe un fragment #. Ce script écrit donc, depuis le registre réel :
     outils/<id>.html    une page par outil (description, image, réglages, lien vers l'atelier)
     outils/index.html   la liste de tous les outils
     outils/img/<id>.jpg l'image de chaque page, rendue par l'outil lui-même (seed de vignette, 1200 × 630)
     llms.txt            le résumé pour les agents IA (https://llmstxt.org), avec la grammaire des liens
     sitemap.xml         toutes les URL publiques
   Il ouvre index.html en file:// dans Chrome via playwright-core (jamais installé dans le projet) :
     NODE_PATH=<dossier>/node_modules node scripts/generer-pages.js
   Relancer après chaque ajout ou modification d'outil. Ne pas éditer les fichiers générés à la main. */
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const RACINE = path.resolve(__dirname, '..');
const SITE = 'https://peakaboooo.github.io/designlab/';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const IMG_W = 1200, IMG_H = 630;
const AUJOURDHUI = new Date().toISOString().slice(0, 10);

const echap = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const sansPoint = (s) => s.replace(/\.\s*$/, '');

const TYPES = { range: 'curseur', select: 'liste', toggle: 'interrupteur', texte: 'texte', image: 'image importée', dessin: 'dessin à la main' };

function plage(p) {
  if (p.type === 'range') return p.min + ' à ' + p.max + (p.pas ? ', pas ' + p.pas : '');
  // Le libellé n'est ajouté que s'il dit autre chose que la valeur (« fleur (Fleur) » ne sert à rien).
  const pareil = (a, b) => a.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase() === b.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (p.type === 'select') return p.options.map((o) => o.valeur + (pareil(o.label, o.valeur) ? '' : ' (' + o.label + ')')).join(', ');
  if (p.type === 'toggle') return '0 ou 1';
  if (p.type === 'texte') return (p.max || 40) + ' caractères au plus';
  return '';
}
function defaut(p) {
  if (p.type === 'toggle') return p.defaut ? '1' : '0';
  if (p.type === 'image' || p.type === 'dessin') return 'vide';
  return String(p.defaut);
}

// Bandeau commun, repris de index.html (logo en ligne) pour que les pages ressemblent au site.
function logo(html) {
  const m = /<a class="barre-logo"[\s\S]*?<\/svg><\/a>/.exec(html);
  if (!m) throw new Error('Logo introuvable dans index.html');
  return m[0].replace('href="#/"', 'href="../"').replace('aria-label="GL Studio, DesignLab, accueil"', 'aria-label="DesignLab, accueil"');
}

function gabarit({ titre, description, canonique, image, imageAlt, jsonld, corps, logoHtml }) {
  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <!-- Page générée par scripts/generer-pages.js : ne pas l'éditer à la main. -->
  <title>${echap(titre)}</title>
  <meta name="description" content="${echap(description)}">
  <meta name="robots" content="index, follow, max-image-preview:large">
  <meta name="theme-color" content="#1A1A1A">
  <link rel="canonical" href="${canonique}">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="fr_FR">
  <meta property="og:site_name" content="DesignLab">
  <meta property="og:title" content="${echap(titre)}">
  <meta property="og:description" content="${echap(description)}">
  <meta property="og:url" content="${canonique}">
  <meta property="og:image" content="${image}">
  <meta property="og:image:width" content="${IMG_W}">
  <meta property="og:image:height" content="${IMG_H}">
  <meta property="og:image:alt" content="${echap(imageAlt)}">
  <meta name="twitter:card" content="summary_large_image">
  <script type="application/ld+json">
${JSON.stringify(jsonld, null, 2)}
  </script>
  <script>
    // Thème mémorisé par le site (même clé que index.html), avant tout rendu.
    try {
      var t = localStorage.getItem('dl:theme');
      if (t === '"light"' || t === '"dark"') document.documentElement.setAttribute('data-theme', JSON.parse(t));
    } catch (e) {}
  </script>
  <link rel="icon" type="image/png" href="../asset/favicon.png">
  <link rel="stylesheet" href="../vendor/fonts/fonts.css">
  <link rel="stylesheet" href="../css/style.css">
  <link rel="stylesheet" href="../css/pages.css">
</head>
<body class="page-statique">
  <a class="saut" href="#contenu">Aller au contenu</a>
  <header class="barre">
    ${logoHtml}
    <p class="barre-info">Générateurs visuels · hors ligne</p>
  </header>
  <main id="contenu" class="page">
${corps}
  </main>
  <footer class="page-pied">
    <p>DesignLab, par gappy. Gratuit, sans compte, tout est calculé dans ton navigateur. Code sous licence WTFPL.</p>
    <p><a href="../">Accueil</a> · <a href="./">Tous les outils</a> · <a href="../llms.txt">llms.txt</a></p>
  </footer>
</body>
</html>
`;
}

function pageOutil(o, i, tous, logoHtml) {
  const prec = tous[(i - 1 + tous.length) % tous.length];
  const suiv = tous[(i + 1) % tous.length];
  const url = SITE + 'outils/' + o.id + '.html';
  const image = SITE + 'outils/img/' + o.id + '.jpg';
  const atelier = '../#/' + o.id + '?' + o.query;
  const fichiers = o.vectoriel ? 'Vectoriel · PNG, JPEG, SVG' : 'Image · PNG, JPEG';
  const titre = o.nom + ', ' + sansPoint(o.description).replace(/^./, (c) => c.toLowerCase()) + ' · DesignLab';
  const description = sansPoint(o.description) + '. Générateur gratuit dans le navigateur : règle, tire une seed, exporte en ' +
    (o.vectoriel ? 'PNG, JPEG ou SVG' : 'PNG ou JPEG') + ' jusqu\'à 8000 px.';
  const alt = o.nom + ' : ' + sansPoint(o.description) + ' (seed ' + o.seed + ', réglages par défaut).';

  const lignes = o.params.map((p) => `          <tr>
            <th scope="row">${echap(p.label)}${p.groupe ? `<span class="page-groupe">${echap(p.groupe)}</span>` : ''}</th>
            <td><code>${echap(p.cle)}</code></td>
            <td>${echap(TYPES[p.type] || p.type)}</td>
            <td>${echap(plage(p))}</td>
            <td><code>${echap(defaut(p))}</code></td>
          </tr>`).join('\n');

  const jsonld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        '@id': url + '#outil',
        name: o.nom + ' (DesignLab ' + o.numero + ')',
        url: SITE + '#/' + o.id,
        description: o.description,
        image: image,
        applicationCategory: 'DesignApplication',
        operatingSystem: 'Navigateur web',
        inLanguage: 'fr',
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
        isPartOf: { '@type': 'WebApplication', name: 'DesignLab', url: SITE }
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'DesignLab', item: SITE },
          { '@type': 'ListItem', position: 2, name: 'Outils', item: SITE + 'outils/' },
          { '@type': 'ListItem', position: 3, name: o.nom, item: url }
        ]
      }
    ]
  };

  const corps = `    <nav class="page-fil" aria-label="Fil d'Ariane"><a href="../">DesignLab</a> <span aria-hidden="true">/</span> <a href="./">Outils</a> <span aria-hidden="true">/</span> <span aria-current="page">${echap(o.nom)}</span></nav>
    <article class="page-outil">
      <header class="page-tete">
        <p class="page-numero">${o.numero} · ${echap(o.familleNom)}</p>
        <h1>${echap(o.nom)}</h1>
        <p class="page-desc">${echap(o.description)}</p>
        <p class="page-meta">${fichiers} · ${echap(o.libs.join(', '))}</p>
        <p><a class="bouton bouton-accent page-ouvrir" href="${echap(atelier)}">Ouvrir ${echap(o.nom)} dans l'atelier</a></p>
      </header>
      <figure class="page-image">
        <a href="${echap(atelier)}"><img src="img/${o.id}.jpg" width="${IMG_W}" height="${IMG_H}" alt="${echap(alt)}"></a>
        <figcaption>Seed <code>${echap(o.seed)}</code>, réglages et palette par défaut. Le bouton ouvre exactement cette image.</figcaption>
      </figure>
      <section class="page-section" aria-labelledby="titre-reglages">
        <h2 id="titre-reglages">Réglages</h2>
        <p>${o.params.length} réglages, ${o.nbCouleurs} couleurs (la première est le fond${o.fondTransparent ? ', qui peut être transparent' : ''}). Palette par défaut : ${o.palette.map((c) => `<code>${c}</code>`).join(' ')}.</p>
        <div class="page-tableau"><table>
          <thead><tr><th scope="col">Réglage</th><th scope="col">Clé</th><th scope="col">Type</th><th scope="col">Valeurs</th><th scope="col">Défaut</th></tr></thead>
          <tbody>
${lignes}
          </tbody>
        </table></div>
      </section>
      <section class="page-section" aria-labelledby="titre-lien">
        <h2 id="titre-lien">Un lien, une image</h2>
        <p>L'image dépend seulement des réglages, de la seed, de la palette et du format, tous écrits dans l'adresse. Le même lien redonne la même image, chez n'importe qui. Celui de l'image ci-dessus :</p>
        <p class="page-url"><code>${echap(SITE + '#/' + o.id + '?' + o.query)}</code></p>
      </section>
    </article>
    <nav class="page-voisins" aria-label="Autres outils">
      <a href="${prec.id}.html"><span>Précédent</span> ${prec.numero} ${echap(prec.nom)}</a>
      <a href="${suiv.id}.html"><span>Suivant</span> ${suiv.numero} ${echap(suiv.nom)}</a>
    </nav>`;

  return gabarit({ titre, description, canonique: url, image, imageAlt: alt, jsonld, corps, logoHtml });
}

function pageListe(tous, familles, logoHtml) {
  const url = SITE + 'outils/';
  const parFamille = Object.keys(familles).map((f) => ({ nom: familles[f], outils: tous.filter((o) => o.famille === f) })).filter((g) => g.outils.length);
  const corps = `    <nav class="page-fil" aria-label="Fil d'Ariane"><a href="../">DesignLab</a> <span aria-hidden="true">/</span> <span aria-current="page">Outils</span></nav>
    <header class="page-tete">
      <h1>Les ${tous.length} générateurs</h1>
      <p class="page-desc">Fonds, motifs, textures et affiches calculés dans le navigateur. Chaque image a sa seed et s'exporte jusqu'à 8000 px, en SVG pour les outils vectoriels.</p>
      <p><a class="bouton bouton-accent page-ouvrir" href="../">Ouvrir DesignLab</a></p>
    </header>
${parFamille.map((g) => `    <section class="page-section" aria-label="${echap(g.nom)}">
      <h2>${echap(g.nom)}</h2>
      <ul class="page-grille">
${g.outils.map((o) => `        <li><a href="${o.id}.html"><img src="img/${o.id}.jpg" width="${IMG_W}" height="${IMG_H}" alt="" loading="lazy"><span class="page-numero">${o.numero}</span> <strong>${echap(o.nom)}</strong><span class="page-carte-desc">${echap(o.description)}</span></a></li>`).join('\n')}
      </ul>
    </section>`).join('\n')}`;
  const jsonld = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Générateurs de DesignLab',
    numberOfItems: tous.length,
    itemListElement: tous.map((o, i) => ({ '@type': 'ListItem', position: i + 1, name: o.nom, url: SITE + 'outils/' + o.id + '.html' }))
  };
  return gabarit({
    titre: 'Les ' + tous.length + ' générateurs visuels de DesignLab',
    description: tous.length + ' générateurs gratuits de fonds, motifs, textures et affiches, dans le navigateur. Seed partageable, export PNG, JPEG ou SVG jusqu\'à 8000 px.',
    canonique: url, image: SITE + 'asset/partage.jpg?v=2', imageAlt: 'DesignLab, générateurs visuels', jsonld, corps, logoHtml
  });
}

function llms(tous, familles) {
  const parFamille = Object.keys(familles).map((f) => ({ nom: familles[f], outils: tous.filter((o) => o.famille === f) })).filter((g) => g.outils.length);
  return `# DesignLab

> ${tous.length} générateurs visuels procéduraux gratuits (fonds, motifs, textures, affiches) qui tournent entièrement dans le navigateur, sans compte ni serveur. Chaque image est déterminée par ses réglages, sa seed, sa palette et son format, tous écrits dans l'adresse : un lien redonne exactement la même image. Export PNG ou JPEG jusqu'à 8000 px, SVG pour les outils vectoriels. Site en français.

- Application : ${SITE}
- Une page statique par outil (description, image, réglages) : ${SITE}outils/
- Code source (licence WTFPL) : https://github.com/peakaboooo/designlab

## Construire un lien vers une image précise

L'application est une seule page, les outils sont des routes après le \`#\` :

\`${SITE}#/<id>?s=<seed>&f=<largeur>x<hauteur>&p=<clé>:<valeur>,<clé>:<valeur>&c=<hex>-<hex>-...&t=1\`

- \`s\` : seed, texte libre sensible à la casse (encodé en URL). Même seed, même image.
- \`f\` : format en pixels, 16 à 8000 par côté (ex. \`1080x1350\`).
- \`p\` : réglages, paires \`clé:valeur\` séparées par des virgules ; valeurs encodées en URL, virgule écrite \`%2C\`, interrupteurs en 0 ou 1. Un réglage absent prend sa valeur par défaut.
- \`c\` : couleurs en hexadécimal sans \`#\`, séparées par des tirets. La première est le fond, les suivantes les encres.
- \`t=1\` : fond transparent (outils qui le permettent).
- Sans paramètre (\`${SITE}#/<id>\`), l'outil s'ouvre sur une seed nouvelle à chaque visite.

Les clés, plages et valeurs par défaut de chaque outil sont listées ci-dessous et sur sa page. Le rendu demande JavaScript (canvas, WebGL) : un agent sans navigateur peut construire et partager le lien, pas obtenir l'image.

## Outils

${parFamille.map((g) => `### ${g.nom}

${g.outils.map((o) => `- [${o.numero} ${o.nom}](${SITE}outils/${o.id}.html) (\`${o.id}\`${o.vectoriel ? ', vectoriel' : ''}) : ${sansPoint(o.description)}. Réglages : ${o.params.map((p) => '`' + p.cle + '` ' + (p.type === 'range' ? p.min + '-' + p.max : p.type === 'select' ? '{' + p.options.map((x) => x.valeur).join('|') + '}' : p.type === 'toggle' ? '0|1' : TYPES[p.type])).join(', ')}.`).join('\n')}`).join('\n\n')}

## Optional

- [Liste de tous les outils](${SITE}outils/)
- [Lisez-moi du dépôt](https://github.com/peakaboooo/designlab#readme)
`;
}

function sitemap(tous) {
  const urls = [SITE, SITE + 'outils/'].concat(tous.map((o) => SITE + 'outils/' + o.id + '.html'));
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- Généré par scripts/generer-pages.js. Les routes #/… de l'application ne sont pas indexables :
     chaque outil a sa page statique dans outils/. -->
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls.map((u) => {
    const o = tous.find((x) => u.endsWith('/' + x.id + '.html'));
    return `  <url>
    <loc>${u}</loc>
    <lastmod>${AUJOURDHUI}</lastmod>${o ? `
    <image:image><image:loc>${SITE}outils/img/${o.id}.jpg</image:loc></image:image>` : ''}
  </url>`;
  }).join('\n')}
</urlset>
`;
}

(async () => {
  const html = fs.readFileSync(path.join(RACINE, 'index.html'), 'utf8');
  const logoHtml = logo(html);
  const navigateur = await chromium.launch({ executablePath: CHROME, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await navigateur.newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  await page.goto('file:///' + path.join(RACINE, 'index.html').replace(/\\/g, '/'));
  await page.waitForFunction(() => window.DL && DL.outils && DL.outils.length > 0 && DL.rendre && DL.etatVersQuery);

  // Métadonnées tirées du registre (rien n'est recopié à la main).
  const donnees = await page.evaluate(() => ({
    familles: DL.familles,
    outils: DL.outils.map((o) => {
      const e = DL.etatParDefaut(o);
      return {
        id: o.id, numero: o.numero, nom: o.nom, famille: o.famille, familleNom: DL.familles[o.famille] || o.famille,
        description: o.description, libs: o.libs, vectoriel: !!o.vectoriel, fondTransparent: o.fondTransparent,
        nbCouleurs: o.nbCouleurs, palette: e.couleurs, seed: e.seed,
        params: o.params.map((p) => ({
          cle: p.cle, label: p.label, type: p.type, min: p.min, max: p.max, pas: p.pas, defaut: p.defaut, groupe: p.groupe,
          options: p.options && p.options.map((x) => (typeof x === 'object' ? { valeur: String(x.valeur), label: String(x.label) } : { valeur: String(x), label: String(x) }))
        }))
      };
    })
  }));

  /* Vignettes de l'accueil (outils/img/v/<empreinte>.webp) : exactement le rendu que app.js ferait
     en direct (état par défaut, 360 × 360). Le nom vient de DL.empreinteVignette : une vignette
     périmée n'est jamais affichée, l'accueil retombe sur le rendu en direct. */
  await page.waitForFunction(() => typeof DL.empreinteVignette === 'function');
  const dossierV = path.join(RACINE, 'outils', 'img', 'v');
  fs.rmSync(dossierV, { recursive: true, force: true });
  fs.mkdirSync(dossierV, { recursive: true });
  for (const o of donnees.outils) {
    const v = await page.evaluate(async ({ id, t }) => {
      const outil = DL.parId[id];
      const url = await DL.rendre(outil, DL.etatParDefaut(outil), t, t, { dediee: true, vers: (cv) => cv.toDataURL('image/webp', 0.86) });
      return { url, nom: DL.empreinteVignette(outil) };
    }, { id: o.id, t: 360 });
    fs.writeFileSync(path.join(dossierV, v.nom + '.webp'), Buffer.from(v.url.split(',')[1], 'base64'));
  }

  fs.mkdirSync(path.join(RACINE, 'outils', 'img'), { recursive: true });
  for (const o of donnees.outils) {
    const res = await page.evaluate(async ({ id, w, h }) => {
      const outil = DL.parId[id];
      const e = DL.etatParDefaut(outil);
      e.format = { w, h };
      const url = await DL.rendre(outil, e, w, h, {
        dediee: true,
        vers: (cv) => {
          // Fond opaque pour le JPEG (un outil à fond transparent laisserait du noir).
          const c = document.createElement('canvas'); c.width = w; c.height = h;
          const x = c.getContext('2d'); x.fillStyle = e.couleurs[0]; x.fillRect(0, 0, w, h); x.drawImage(cv, 0, 0, w, h);
          return c.toDataURL('image/jpeg', 0.82);
        }
      });
      return { url, query: DL.etatVersQuery(e, outil) };
    }, { id: o.id, w: IMG_W, h: IMG_H });
    o.query = res.query;
    fs.writeFileSync(path.join(RACINE, 'outils', 'img', o.id + '.jpg'), Buffer.from(res.url.split(',')[1], 'base64'));
    process.stdout.write(o.numero + ' ');
  }
  await navigateur.close();

  const tous = donnees.outils;
  tous.forEach((o, i) => fs.writeFileSync(path.join(RACINE, 'outils', o.id + '.html'), pageOutil(o, i, tous, logoHtml)));
  fs.writeFileSync(path.join(RACINE, 'outils', 'index.html'), pageListe(tous, donnees.familles, logoHtml));
  fs.writeFileSync(path.join(RACINE, 'llms.txt'), llms(tous, donnees.familles));
  fs.writeFileSync(path.join(RACINE, 'sitemap.xml'), sitemap(tous));
  console.log('\n' + tous.length + ' pages écrites.' + (erreurs.length ? ' Erreurs dans la page : ' + erreurs.join(' | ') : ''));
})().catch((e) => { console.error(e); process.exit(1); });
