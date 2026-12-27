# 📅 Mon Calendrier Perso

Site statique (HTML / CSS / JS sans étape de build) prêt pour **GitHub Pages**, conçu pour afficher des événements par **mois** et par **semaine** et être alimenté quotidiennement par une IA via `data/events.json`.

## Contenu initial inclus
- **La Ferme de la Croix Blanche (Drocourt)** : dates de ventes au détail 2026–2027 avec horaires exacts (vendredi 13h30–19h00, samedi 09h00–13h00, dimanche 09h00–12h00).
- **Collecte des déchets GPSEO** — transcrit depuis le calendrier PDF 2027 :
  - Ordures ménagères (tous les mardis)
  - Emballages recyclables / bac jaune (jeudis semaines paires, hors 6 mai Ascension)
  - Encombrants (23 févr., 23 mars, 18 mai, 24 août, 23 nov. 2027)
  - Végétaux (lundis semaines paires du 22 mars au 29 nov. 2027)
- **Cinéma UGC (anciens films / ressorties uniquement)** : suivi restreint à 3 cinémas (`UGC Ciné Cité Cergy-le-Haut`, `UGC Plaisir`, `C2L Poissy`), avec **19 séances UGC Culte / Rétrospective réelles** déjà chargées pour janvier 2027 (Plaisir & C2L Poissy ; aucune programmée actuellement à Cergy-le-Haut).
- **Jours fériés 2027** (pratique pour repérer les éventuels décalages de collecte).

## Tester en local
```bash
cd ~/Documents/Dev/calendrier
python3 -m http.server 8000
```
Puis ouvrir http://localhost:8000.

## Publier sur GitHub Pages
1. Créer un dépôt GitHub (ex. `calendrier`) et pousser ce dossier sur la branche `main`.
2. Dans **Settings → Pages → Build and deployment**, choisir **GitHub Actions**.
3. Le workflow `.github/workflows/pages.yml` valide `data/events.json` puis déploie automatiquement le site.

## Ajouter des événements
- **Depuis le site** : cliquer sur **+ Ajouter** (ou sur un jour). Les ajouts sont sauvegardés dans le navigateur (`localStorage`). Pour les rendre permanents sur GitHub Pages, utiliser **Données → Télécharger events.json** puis remplacer `data/events.json` dans le dépôt.
- **Par une IA chaque jour** : voir [AI_GUIDE.md](./AI_GUIDE.md) et `data/sources.json`.

## Validation
```bash
python3 scripts/validate.py
```
