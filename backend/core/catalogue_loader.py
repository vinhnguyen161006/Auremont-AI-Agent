"""Load the project catalogue from `seed-data/` into the `projects` table.

Runs at startup through `bootstrap_data`. To run it by hand:

    python -m backend.core.catalogue_loader
"""

import json
import logging
from pathlib import Path

from backend.core.config import get_settings
from backend.core.mysql_client import SessionLocal
from backend.models.project import Project

logger = logging.getLogger(__name__)

SEED_DIR = Path(__file__).resolve().parents[2] / "seed-data"
MANIFEST_PATH = SEED_DIR / "project_images_manifest.json"


def catalogue_files() -> list[Path]:
    """Every seed file that describes one project."""
    return [
        SEED_DIR / "vinhomes_ocean_park.json",
        *sorted((SEED_DIR / "villas-shops").glob("*.json")),
        *sorted((SEED_DIR / "apartments").glob("*.json")),
    ]


def gallery_by_slug() -> dict[str, list[str]]:
    """Photo URLs of each project, built from the image manifest.

    Many photos are listed twice: `<slug>/<file>` and `<slug>/<category>/<file>`. Only the
    copy with a category is kept, because the folder name is the only record of what the
    photo shows, and `answer_images_service` matches questions against it.
    """
    if not MANIFEST_PATH.exists():
        return {}

    base_url = get_settings().project_images_base_url.rstrip("/")
    grouped: dict[str, dict[str, str]] = {}
    for key in json.loads(MANIFEST_PATH.read_text(encoding="utf-8")).get("images", []):
        slug, _, rest = key.partition("/")
        if not rest:
            continue
        filename = rest.rsplit("/", 1)[-1]
        by_filename = grouped.setdefault(slug, {})
        if filename in by_filename and "/" not in rest:
            continue
        by_filename[filename] = f"{base_url}/{key}"
    return {slug: list(by_filename.values()) for slug, by_filename in grouped.items()}


def load_catalogue() -> int:
    """Insert or update every project. One bad file is logged and skipped. Returns the number loaded."""
    galleries = gallery_by_slug()
    loaded = 0
    db = SessionLocal()
    try:
        for path in catalogue_files():
            try:
                details = json.loads(path.read_text(encoding="utf-8"))
                info = details["project"]
                details.setdefault("images", {})["gallery"] = galleries.get(info["id"], [])
                location = info.get("location") or {}

                row = db.get(Project, info["id"])
                if row is None:
                    row = Project(id=info["id"])
                    db.add(row)
                row.name = _display_name(info)
                row.location = ", ".join(filter(None, [location.get("district"), location.get("city")])) or None
                row.description = info.get("description")
                row.details = details
                db.commit()
                loaded += 1
            except Exception:
                db.rollback()
                logger.exception("Could not load the catalogue file %s.", path.name)
    finally:
        db.close()
    return loaded


def _display_name(info: dict) -> str:
    """The full name, except for villa sub-zones, whose full name is too long for a card."""
    short_name = info.get("name") or ""
    full_name = info.get("full_name") or ""
    if short_name and "tiểu khu" in full_name.lower():
        return f"{short_name} - Vinhomes Ocean Park"
    return full_name or short_name or info["id"]


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    logger.info("Loaded %d projects.", load_catalogue())
