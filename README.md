# 📊 Nexus Santé

[![Rejoindre le Discord Nexus](https://img.shields.io/badge/Discord-Rejoindre-5865F2?logo=discord&logoColor=white)](https://discord.gg/KV7V337FuM)

> 💬 **Une question, une idée, un bug ?** Rejoignez le Discord Nexus : https://discord.gg/KV7V337FuM
>
> ⭐ **Ce projet vous est utile ?** Mettez-lui une étoile, en haut à droite de cette page : cela aide les autres à le trouver.

*Anciennement « Health Dashboard Card ».*

[![HACS](https://img.shields.io/badge/HACS-Custom-41BDF5.svg)](https://github.com/hacs/integration)
[![Version](https://img.shields.io/github/v/release/xez7082/health-dashboard-card)](https://github.com/xez7082/health-dashboard-card/releases)
[![Licence](https://img.shields.io/github/license/xez7082/health-dashboard-card)](LICENSE)

Une carte **Home Assistant** pour suivre la santé, la forme, le sommeil, la nutrition et le poids d'une ou plusieurs personnes.

![Vue globale](https://raw.githubusercontent.com/xez7082/health-dashboard-card/main/docs/carte.png)

*Données fictives.*

## Fonctions

- Autant de profils que nécessaire, avec un bouton par personne.
- Capteurs rangés automatiquement par section.
- Suivi du poids vers un objectif, en perte comme en prise de poids.
- Un appui sur une valeur ouvre son historique.
- Éditeur visuel avec choix des capteurs, des icônes et des couleurs dans des listes.
- Textes de 12 px au minimum, fort contraste, zones tactiles de 48 px.
- S'adapte au téléphone, à la tablette et à l'ordinateur.

## Installation

### Avec HACS

1. HACS → menu ⋮ → **Dépôts personnalisés**.
2. Ajoutez `https://github.com/xez7082/health-dashboard-card`, type **Tableau de bord**.
3. Installez **Health Dashboard Card**, puis rechargez la page.

### À la main

1. Copiez `health-dashboard-card.js` dans `/config/www/`.
2. Paramètres → Tableaux de bord → ⋮ → Ressources : ajoutez `/local/health-dashboard-card.js`, type **Module JavaScript**.

## Configuration

Ajoutez la carte depuis le tableau de bord : tout se règle dans l'éditeur visuel.

![Éditeur](https://raw.githubusercontent.com/xez7082/health-dashboard-card/main/docs/editeur.png)

En YAML :

```yaml
type: custom:health-dashboard-card
height: calc(100vh - 56px)   # facultatif
people:
  - name: Jean
    image: /local/jean.jpg
    weight_entity: sensor.jean_poids
    start: 92
    ideal: 80
    sensors:
      - entity: sensor.jean_pas
        name: Pas
        icon: mdi:walk
        cat: forme
      - entity: sensor.jean_sommeil_profond
        name: Sommeil profond
        icon: mdi:weather-night
        cat: sommeil
        decimals: 1
```

Un exemple complet se trouve dans [example-config.yaml](example-config.yaml). Pour saisir vos mesures à la main, voyez [sensors-config.yaml](sensors-config.yaml).

### Options de la carte

| Option | Rôle | Par défaut |
| :--- | :--- | :--- |
| `people` | Liste des profils | obligatoire |
| `current_person_idx` | Profil affiché à l'ouverture (0 = premier) | `0` |
| `title` | Sous-titre | `Tableau de bord santé` |
| `height` | Hauteur fixe : `500` ou `calc(100vh - 56px)` | automatique |

Avec `height`, le contenu se resserre pour tenir sans défilement. S'il y a trop de capteurs pour rester lisible, la carte s'agrandit au lieu de couper le contenu.

### Options d'un profil

| Option | Rôle |
| :--- | :--- |
| `name` | Nom affiché |
| `image` | Adresse de la photo |
| `weight_entity` | Capteur de poids (sans lui, le bloc poids est masqué) |
| `start` / `ideal` | Poids de départ et objectif |
| `sensors` | Liste des capteurs |

### Options d'un capteur

| Option | Rôle | Par défaut |
| :--- | :--- | :--- |
| `entity` | Entité Home Assistant | obligatoire |
| `name` | Nom affiché | nom de l'entité |
| `cat` | `forme`, `sommeil`, `sante`, `nutrition` ou un nom libre | `forme` |
| `unit` | Unité | celle de l'entité |
| `decimals` | Nombre de décimales | 2 au maximum |
| `icon` | Icône `mdi:…` ou emoji | celle de l'entité |
| `col` | Couleur de l'icône et du cadre | celle de la section |

## Couleurs

Variables à définir dans votre thème ou avec `card_mod` :

| Variable | Rôle | Par défaut |
| :--- | :--- | :--- |
| `--hdc-background` | Fond | `#0d1321` |
| `--hdc-accent` | Couleur principale | `#22d3ee` |
| `--hdc-text` | Texte | `#f8fafc` |
| `--hdc-muted` | Texte secondaire | `#cbd5e1` |

## Venir d'une ancienne version

Les configurations des versions 1 à 6 sont reconnues et converties automatiquement. Les réglages de position et de taille (`x`, `y_off`, `w`, `h`, `fs_*`) sont ignorés, car le placement est automatique.

La carte n'a plus une hauteur fixe de 500 px. Pour la retrouver, ajoutez `height: 500`.

## Licence

[MIT](LICENSE)
