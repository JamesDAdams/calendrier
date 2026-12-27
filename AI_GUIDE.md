# Guide de mise à jour quotidienne par IA (`data/events.json`)

Ce dépôt alimente un calendrier statique publié sur GitHub Pages. **Toutes les données affichées proviennent de `data/events.json`** (et les sources à surveiller sont listées dans `data/sources.json`).

## Workflow quotidien recommandé

1. Lire `data/sources.json` pour connaître la liste des sources actives et leur fréquence.
2. Vérifier chaque source :
   - **Ferme de la Croix Blanche** (`ferme-croix-blanche`, mensuel) : vérifier https://www.la-ferme-de-la-croix-blanche.fr/nos-ventes-au-detail pour détecter de nouvelles dates ou modifications d'horaires.
   - **Collecte des déchets GPSEO** (`gpseo-dechets`, hebdo) : vérifier https://infos-dechets.gpseo.fr/ pour tout décalage lié aux jours fériés ou changement de planning.
   - **Cinéma UGC — anciens films / ressorties** (`ugc-ressorties`, quotidien) : récupérer **UNIQUEMENT les anciens films qui repassent** (Sélection UGC Culte, reprises, copies restaurées, rétrospectives/classiques) et **UNIQUEMENT dans ces 3 cinémas** :
     - [UGC Ciné Cité Cergy-le-Haut](https://www.ugc.fr/cinema-ugc-cine-cite-cergy-le-haut.html) (`cinemaId=16`)
     - [UGC Plaisir](https://www.ugc.fr/cinema-ugc-plaisir.html) (`cinemaId=55`)
     - [C2L Poissy](https://www.ugc.fr/cinema-c2l-poissy.html) (`cinemaId=54`)
     - Endpoint AJAX utile : `https://www.ugc.fr/cinemaAjaxAction!getDoNotMissWithSlider.action?doNotMissCategoryId=3&cinemaId=<ID>`
     - Exclure les nouveautés et les films récents (y compris *Les Incontournables* de l'année passée).
     - **Regroupement obligatoire** : si le même film passe dans plusieurs cinémas le même jour, créer **une seule entrée** avec les champs `movie` (affiche, réalisateur, casting, date de sortie, durée, genres, synopsis, label) et `screenings` (tableau avec un objet par cinéma : `cinema`, `startTime`, `endTime`, `version` `VOSTF`/`VF`, `room`, `label`, `bookingUrl`, `filmUrl`). Les détails `version`/`endTime`/`room` sont disponibles sur la page `reservationSeances.html?id=...`.
3. Mettre à jour `data/events.json` :
   - **Ne jamais dupliquer** un événement existant : réutiliser des `id` déterministes (ex : `ferme-2027-01-08`, `om-2027-01-05`, `rec-2027-01-14`, `enc-2027-02-23`, `veg-2027-03-22`, `ugc-2027-01-15-blade-runner`).
   - Conserver les événements existants encore valides (y compris ceux ajoutés manuellement par l'utilisateur).
   - Mettre à jour `lastUpdated` (ISO 8601 avec fuseau, ex. `2027-01-05T07:00:00+01:00`) et `updatedBy` (ex. `"IA quotidienne"`) dans `data/events.json`.
   - Mettre à jour `lastUpdated` et `nextUpdate` pour chaque source vérifiée dans `data/sources.json` (cinéma UGC : `+1 jour`, déchets GPSEO : `+7 jours`, ferme : `+1 mois`).
   - Trier `events` par `date`, puis `startTime`, puis `title`.
4. Valider le fichier :
   ```bash
   python3 scripts/validate.py
   ```
5. Commiter et pousser sur `main` → GitHub Actions redéploie automatiquement GitHub Pages.

## Format d'un événement

```json
{
  "id": "ugc-2027-01-20-mulholland-drive",
  "title": "UGC Culte : Mulholland Drive",
  "date": "2027-01-20",
  "endDate": "2027-01-20",
  "allDay": false,
  "startTime": "20:00",
  "endTime": "22:30",
  "category": "cinema",
  "location": "UGC Ciné Cité",
  "description": "Projection en copie restaurée (VOSTFR).",
  "sourceId": "ugc-ressorties",
  "sourceUrl": "https://www.ugc.fr/cinemas.html",
  "tags": ["ugc", "culte", "ressortie"]
}
```

### Champs
- **Obligatoires** : `id` (unique), `title`, `date` (`YYYY-MM-DD`), `allDay` (booléen), `category` (doit exister dans `categories`).
- **Optionnels** : `endDate` (`YYYY-MM-DD`, pour un événement multi-jours), `startTime` / `endTime` (`HH:MM`, si `allDay: false`), `location`, `description`, `sourceId`, `sourceUrl`, `tags` (tableau de chaînes).

### Catégories existantes
| `id` | Libellé | Usage |
| --- | --- | --- |
| `ferme` | Ferme (viande) | Jours d'ouverture de la vente au détail |
| `dechets_om` | Ordures ménagères | Bac gris / ordures ménagères |
| `dechets_jaune` | Recyclables (bac jaune) | Emballages recyclables (semaines paires) |
| `dechets_encombrants` | Encombrants | Collecte des encombrants |
| `dechets_vegetaux` | Végétaux | Collecte des déchets verts |
| `cinema` | Cinéma UGC | Ressorties, UGC Culte, événements cinéma |
| `perso` | Perso / Ajouté | Notes et événements personnels |
| `ferie` | Jours fériés | Jours fériés français |

Pour ajouter un nouveau thème (ex. concerts, vide-greniers, promos, sport), ajouter simplement une entrée dans `categories` (avec `id`, `label`, `color`, `bg`, `darkBg`, `icon`) et éventuellement dans `data/sources.json`.
