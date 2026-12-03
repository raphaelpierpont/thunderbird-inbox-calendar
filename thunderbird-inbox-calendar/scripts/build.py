"""Build the dependency-free Thunderbird extension as an XPI."""
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parents[1]
source = root / "src"
manifest = json.loads((source / "manifest.json").read_text(encoding="utf-8"))
target = root / "dist" / f"inbox-calendar-{manifest['version']}.xpi"
target.parent.mkdir(exist_ok=True)
with ZipFile(target, "w", ZIP_DEFLATED) as archive:
    for file in sorted(source.rglob("*")):
        if file.is_file():
            archive.write(file, file.relative_to(source).as_posix())
with ZipFile(target) as archive:
    assert archive.testzip() is None
    assert "manifest.json" in archive.namelist()
print(target)
