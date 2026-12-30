# HUD de Dom

Barre de combat pour Foundry VTT (version 13 et plus) et D&D 5e. Elle apparaît quand on clique sur un jeton et lit la fiche en direct.

## Installation

Dans Foundry : **Add-on Modules → Install Module**, puis coller ce lien dans **Manifest URL** :

```
https://raw.githubusercontent.com/Serragard/dom-hud/main/module.json
```

Ensuite, activer **HUD de Dom** dans **Manage Modules**. Désactiver les autres barres du même genre (BG3 Inspired Hotbar, Token Action HUD, Argon).

## Pour les joueurs

- **Clique sur ton jeton** pour ouvrir ton HUD, à côté pour le fermer.
- **Onglets** : Ma barre, Sorts, Armes, Capacités, Potions, Parchemins, Objets, Jets.
- **Signets I, II, III…** : les sorts de ce niveau et les emplacements qui restent.
- **Survole une icône** pour lire la fiche. La molette fait défiler un texte long.
- **Ma barre** : vide au départ. Glisse une icône sur l'onglet pour l'ajouter, clic droit dessus pour l'enlever (ou Shift + glisser hors de la barre), **Remplir** pour la refaire d'un coup.
- **Sorts d'un objet magique** : une petite image de l'objet dans le coin, et le nombre de charges encadré. Survole pour voir le nom de l'objet et quand la charge revient. Ces sorts ne dépensent pas d'emplacement.
- **Objet pas équipé** : un petit sac à dos rouge et un contour pointillé. Un soleil veut dire « équipé, mais pas harmonisé ». Clique dessus pour l'équiper : si la place est déjà prise, le HUD demande quoi ranger. En combat, équiper une arme prend l'action bonus (le MJ peut l'enlever dans les réglages).
- **Portrait** : ouvre la feuille. À 0 PV, il lance la Death Save.
- **Légendaires (MJ)** : un onglet pour les monstres qui ont des actions légendaires ou de repaire, avec le coût de chacune et ce qu'il reste.
- **Montrer une image (MJ)** : clic droit sur le portrait. Après confirmation, tous les joueurs connectés voient l'image en grand, sans le nom.
- **✕ à côté d'un sort** : arrête la concentration.
- **Réactions** : le menu de Midi-QOL prend le style du HUD. Survole une réaction pour lire sa fiche.
- **Cibles** : après avoir placé un gabarit, une fenêtre montre qui est touché. **✕** enlève une cible, Shift + clic en ajoute une. Elle s'ouvre aussi quand rien n'est ciblé. L'animation du sort attend « Lancer ».
- **Fenêtres de demande** : le lancement d'un sort, les jets et les questions prennent aussi le style de ton personnage.
- **Chat** : les très longues descriptions arrivent repliées. Clique sur le titre de la carte pour les lire. Chaque joueur peut l'enlever dans les réglages du module.
- **Roue dentée** : couleur et texture du fond (cuir, bois, métal, toile, fumée, écailles de dragon, pierre, parchemin), police, taille et largeur (de 13 à 30 cases par rangée, selon la place).

## Pour le MJ

Un clic sur un monstre ouvre sa fiche en noir. Clique sur une caractéristique pour un test, sur le bouclier pour une sauvegarde, et sur une action pour la lancer.

**Recharge sur un dé** (exemple : « Recharge 5-6 ») : quand la capacité est vide, un bouton **Lancer la recharge (5-6)** apparaît sous son nom au début du tour du monstre. Un clic lance le d6. Réussite : la capacité revient. Échec : le bouton revient au tour suivant. Hors combat, il est toujours là.

## Bon à savoir

- Les jets, les dégâts et la concentration restent gérés par D&D 5e et Midi-QOL.
- Les actions de base (Grapple, Dodge, etc.) viennent de la fiche, ou de Chris's Premades s'il est actif.
- Testé avec Foundry 13.351 et D&D 5e 5.3.3. Pas encore testé en version 14.

Licence MIT. Idée des actions de base : [BG3 Inspired Hotbar](https://github.com/BragginRites/bg3-inspired-hotbar) (MIT).
