#!/usr/bin/env python3
"""Valide data/events.json et data/sources.json avant publication GitHub Pages."""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EVENTS_FILE = ROOT / "data" / "events.json"
SOURCES_FILE = ROOT / "data" / "sources.json"

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


def fail(msg: str) -> None:
    print(f"ERREUR: {msg}", file=sys.stderr)
    sys.exit(1)


def main() -> None:
    if not EVENTS_FILE.exists():
        fail(f"Fichier introuvable : {EVENTS_FILE}")
    if not SOURCES_FILE.exists():
        fail(f"Fichier introuvable : {SOURCES_FILE}")

    data = json.loads(EVENTS_FILE.read_text(encoding="utf-8"))
    sources = json.loads(SOURCES_FILE.read_text(encoding="utf-8"))

    categories = data.get("categories", [])
    cat_ids = {c.get("id") for c in categories if c.get("id")}
    if not cat_ids:
        fail("Aucune catégorie définie dans data/events.json")

    source_ids = {s.get("id") for s in sources.get("sources", []) if s.get("id")}

    seen_ids = set()
    events = data.get("events", [])
    if not isinstance(events, list):
        fail("Le champ 'events' doit être une liste.")

    for i, ev in enumerate(events):
        eid = ev.get("id")
        if not eid or not isinstance(eid, str):
            fail(f"Événement #{i} sans 'id' valide.")
        if eid in seen_ids:
            fail(f"ID dupliqué détecté : {eid}")
        seen_ids.add(eid)

        if not ev.get("title"):
            fail(f"Événement {eid} sans 'title'.")

        date = ev.get("date", "")
        if not DATE_RE.match(date):
            fail(f"Date invalide pour {eid} : {date}")

        end_date = ev.get("endDate")
        if end_date is not None:
            if not DATE_RE.match(end_date):
                fail(f"endDate invalide pour {eid} : {end_date}")
            if end_date < date:
                fail(f"endDate < date pour {eid} ({end_date} < {date})")

        cat = ev.get("category")
        if cat not in cat_ids:
            fail(f"Catégorie inconnue pour {eid} : {cat}")

        if "allDay" not in ev or not isinstance(ev["allDay"], bool):
            fail(f"Champ 'allDay' booléen manquant pour {eid}")

        for tf in ("startTime", "endTime"):
            val = ev.get(tf)
            if val is not None and not TIME_RE.match(val):
                fail(f"{tf} invalide pour {eid} : {val}")

        sid = ev.get("sourceId")
        if sid is not None and sid not in source_ids:
            print(f"AVERTISSEMENT: sourceId '{sid}' ({eid}) absent de data/sources.json")

    print(f"OK — {len(events)} événements, {len(cat_ids)} catégories, {len(source_ids)} sources valides.")


if __name__ == "__main__":
    main()
