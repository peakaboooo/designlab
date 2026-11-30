# DesignLab
 
Des générateurs visuels qui tournent dans le navigateur : motifs, textures, mosaïques, dégradés… 
 
Chaque image possède une seed : partage-la avec n'importe qui, il obtiendra exactement le même résultat.
 
**Site : https://peakaboooo.github.io/designlab/**
 
## Les Outils
 
| Famille | Outils |
|---|---|
| Pixel et glitch | 01 Oddgrid · 10 Fold · 20 Static · 31 Quilt · 34 Prism · 35 Totem |
| Paysages et matières | 02 Terrain · 09 Vein (SVG) · 12 Strate · 15 Shibori · 38 Strand (SVG) |
| Lignes et op-art | 03 Filament · 05 Warp · 13 Moiré (SVG) · 16 Weave · 18 Rise (SVG) · 22 Optic · 32 Zig (SVG) · 33 Vee (SVG) |
| Papier et affiches | 06 Riso · 08 Specimen · 14 Origami · 21 Modular (SVG) · 37 Kiosk · 41 News |
| Motifs et géométrie | 11 Arabesque · 17 Relief · 19 Dahlia · 24 Tokens (SVG) · 43 Girih (SVG, à dessiner) |
| Scènes | 42 Crowd |
| Couleur et trames | 04 Aura · 07 Benday · 25 Sonar · 29 Blot · 39 Pane (SVG) · 40 Stipple |
| Typo | 23 Cipher (SVG) · 28 Smear · 30 Ransom · 36 Atlas |
| Éléments à composer | 26 Gloop (SVG) · 27 Planche (SVG) |
 
## Comment ça marche
 
- Du HTML, du CSS et du JavaScript simple.
- Les réglages, la seed et la palette sont dans l'adresse : copie le lien et tu partages l'image exacte.
- Export en PNG, JPEG ou SVG (pour les outils vectoriels). L'image est recalculée à la taille demandée, jamais agrandie.
- News colle des coupures de journaux : jusqu'à douze articles, chacun avec son titre et son paragraphe. Clique une coupure dans l'image pour réécrire son texte.
- Stipple transforme ta propre photo en pointillé : choisis-la, glisse-la ou colle-la. Elle reste sur ton appareil (rien n'est envoyé) et n'est pas dans le lien partagé.
- Raccourcis : `Espace` régénérer · `P` palette · `R` tout au hasard · `E` export · `Z` précédent · `F` favori.
## Crédits et licences
 
Les bibliothèques et polices sont embarquées dans `vendor/`, chacune avec sa licence dans `vendor/licences/` :
 
- **Bibliothèques** : p5.js (LGPL 2.1), Paper.js (MIT), d3-delaunay (ISC), chroma.js (BSD), GSAP (licence Standard gratuite de Webflow, non libre), icônes Carbon d'IBM (Apache 2.0)
- **Cartes** (outil Sonar) : contours des terres Natural Earth 1:50m (domaine public), via world-atlas (ISC)
- **Polices** : Annotation Mono (interface), Space Grotesk, Space Mono, Archivo Black, Instrument Serif et Dela Gothic One (SIL Open Font License)
- **Logo** : GL Studio
 
- **Interface** : langage visuel inspiré de Toolcraft (Pixel Point, MIT), réécrit en CSS et JavaScript simples

## Licence

Le code de DesignLab est sous **WTFPL** (voir `LICENSE`) : fais-en ce que tu veux. Les bibliothèques, polices et données de `vendor/` gardent leur propre licence (voir plus haut).
