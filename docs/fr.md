# Vigilances de Norvège

Intégration non officielle pour Gladys Assistant : les avertissements de
**crue**, de **glissement de terrain** et d'**avalanche** de NVE (la direction
norvégienne des ressources en eau et de l'énergie), ceux publiés sur
[varsom.no](https://www.varsom.no/en/), pour les communes norvégiennes de votre
choix.

> Cette intégration est sans lien avec NVE, qui ne l'approuve pas. NVE, Varsom
> et les noms des services d'alerte appartiennent à NVE ; ils servent ici
> seulement à dire d'où viennent les données. Aucun logo n'est utilisé.
>
> **Ce n'est pas un système de sécurité.** Suivez les autorités, varsom.no, la
> radio et les alertes de votre téléphone.
>
> Jamais testée avec un vrai Gladys installé en Norvège : elle a été testée
> sur l'API réelle de NVE (depuis la France, en décembre 2026, une
> semaine calme : niveaux verts seulement) et sur un Gladys simulé avec des
> avertissements fictifs.

## Ce que vous obtenez

Un appareil par commune, avec pour chaque risque gardé :

| Fonction                     | Valeurs                                                      |
| ---------------------------- | ------------------------------------------------------------ |
| Niveau crue aujourd'hui      | 1 vert, 2 jaune, 3 orange, 4 rouge ; 0 inconnu ou non évalué |
| Niveau crue demain           | même échelle, la période d'avertissement suivante            |
| Avertissement crue           | l'avertissement en cours en entier (texte)                   |
| Glissement (3 fonctions)     | comme la crue                                                |
| Risque avalanche aujourd'hui | 1 faible à 5 très fort ; 0 inconnu ou non évalué             |
| Risque avalanche demain      | même échelle                                                 |
| Bulletin avalanche           | le bulletin entier de chaque région évaluée de la commune    |

**0 ne veut pas dire « aucun danger »** : c'est le vert (1). 0 veut dire que NVE
n'a pas évalué la journée (une région d'avalanche non évaluée, un jour pas
encore publié), ou que le niveau n'est pas connu : les avertissements n'ont pas
pu être lus depuis plus de 2 heures (ou 3 intervalles de lecture s'ils sont
plus longs). Le texte dit alors depuis quand. Une scène « tout est calme » doit
tester le niveau 1, pas « moins de 2 ».

Les avertissements de crue et de glissement vont de 07:00 à 06:59 le
lendemain, heure norvégienne ; les bulletins d'avalanche de 00:00 à 23:59. Le
niveau change à ces heures tout seul, sans attendre une lecture.

Une commune est dans plusieurs régions de prévision d'avalanche : le niveau est
le plus haut des régions évaluées, et le texte contient le bulletin de chacune.
Les bulletins d'avalanche n'existent que pour les régions de montagne évaluées
par NVE, en hiver ; ailleurs le niveau est 0 et le texte dit que la région
n'est pas évaluée.

### L'avertissement en entier

NVE demande qu'un avertissement soit montré avec toutes ses données. La
fonction texte contient chaque partie donnée par NVE, dans son ordre : niveau,
validité, texte principal, texte d'avertissement, conséquences, conseils, sens
du niveau, causes, type de danger, altitudes exposées, mises à jour ; pour un
bulletin d'avalanche aussi l'évaluation du danger, l'avis d'urgence, les
problèmes d'avalanche, les conseils, la surface de la neige, les couches
fragiles, l'activité récente, les observations et la météo de montagne ; puis
l'heure de lecture et l'attribution. Là où Gladys limite la longueur (2000
caractères dans une carte de widget, 1000 dans un événement de scène, 9000
dans l'action de scène), le texte s'arrête **entre deux parties**, jamais au
milieu d'une, et finit par « [N more parts of this warning: read it in full
on varsom.no] » avec le lien. (Une partie plus longue que sa propre borne, de
2000 à 20 000 caractères selon la partie, est raccourcie et finit par « … » ;
aucune n'a été vue si longue.)

Les textes sont ceux de NVE, en anglais ou en norvégien (réglage « Langue ») :
NVE n'écrit pas en français. Certaines parties des bulletins d'avalanche ne
sont qu'en norvégien.

## Mise en route

1. Installez l'intégration depuis le store.
2. Dans **Communes à surveiller**, tapez des numéros (4 chiffres) ou des noms
   séparés par des virgules, 10 au plus : `4601, Tromsø`. Le bouton
   **Chercher une commune** donne le numéro d'un nom (il existe deux communes
   nommées Herøy : tapez le numéro).
3. Gardez les risques voulus, la langue, l'intervalle (30 minutes par défaut,
   15 au moins), et enregistrez.
4. Ouvrez l'onglet **Découverte** et ajoutez les appareils. Rien n'est lu pour
   une commune avant que son appareil soit ajouté.

Le bouton **Tester** affiche les communes trouvées et les niveaux de la
dernière lecture. Il lance la première lecture quand aucune n'a été faite ;
sinon il ne relit pas NVE (l'intervalle est respecté).

## Scènes

- Déclencheur **Niveau de vigilance atteint** : choisissez la commune, les
  risques (vide : tous) et le niveau (2 jaune / limité, 3 orange / marqué,
  4 rouge / fort, 5 très fort pour les avalanches). Il se déclenche une fois
  par période d'avertissement quand le niveau en cours atteint le niveau
  choisi ; une hausse vers un niveau plus haut dans la même période déclenche
  les niveaux plus hauts. Il se déclenche aussi pour un avertissement déjà en
  cours quand l'appareil est ajouté. Variables : risque, niveau, nom du niveau,
  commune, titre, texte (1000 caractères, parties entières, puis le lien),
  validité, lien.
- Action **Vigilances** : les niveaux et leurs noms pour une commune et les
  avertissements en cours, d'après la dernière lecture (sans requête), pour un
  message.

## Tableau de bord

Le widget **Vigilances** affiche une tuile par risque et une carte par
avertissement en cours avec son texte (Gladys affiche 8 cartes au plus : les
autres sont signalées).

## Rythme et limites

- Une lecture par intervalle : par commune une requête pour les crues et une
  pour les glissements, et une requête pour les bulletins d'avalanche de toutes
  les régions ; une requête à la fois, à une seconde d'écart. La liste des
  communes est lue une fois par jour.
- Un 429 (trop de requêtes) ou un 5xx met toutes les requêtes en pause : au
  moins le `Retry-After` de NVE et 1 minute doublée à chaque nouvel échec,
  jusqu'à 6 heures. La pause et l'heure de la dernière lecture sont gardées dans
  `/data` : un redémarrage ne relit pas plus tôt.
- Une réponse qui n'est pas celle attendue (une page d'erreur, un JSON cassé,
  une commune que NVE ne nomme pas) est une erreur, jamais « aucun
  avertissement » : le dernier bon niveau reste jusqu'à être trop ancien, puis
  il devient inconnu (0).
- NVE garde les anciennes versions de son API au moins 6 mois : une version
  retirée est signalée dans le statut (« mettez l'intégration à jour »).

## Données et licence

Varsler fra Flomvarslingen i Norge og www.varsom.no.
Varsler fra Jordskredvarslingen i Norge og www.varsom.no.
Varsler fra Snøskredvarslingen i Norge og www.varsom.no.

Données de NVE ([api.nve.no](https://api.nve.no/doc/)) sous la
[licence norvégienne pour les données publiques ouvertes (NLOD 2.0)](https://data.norge.no/nlod/en/2.0),
fournies « telles quelles » par NVE. L'intégration assemble les parties de
chaque avertissement sous ses propres intitulés, sans changer leur texte.
