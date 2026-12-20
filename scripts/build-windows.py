"""Assemble the portable Windows app from pinned, checksum-verified runtimes."""
import hashlib
import json
import shutil
import subprocess
import tempfile
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
CACHE = ROOT / ".cache"
ELECTRON = "electron-v45.8.2-win32-x64.zip"


def download(url, name, expected):
    path = CACHE / name
    if not path.is_file():
        with urlopen(url, timeout=180) as response, path.open("wb") as out:
            shutil.copyfileobj(response, out)
    with path.open("rb") as src:
        if hashlib.file_digest(src, "sha256").hexdigest() != expected:
            raise ValueError(f"Checksum mismatch for {name}. Clear this file from .cache and retry.")
    return path


def build():
    DIST.mkdir(exist_ok=True)
    CACHE.mkdir(exist_ok=True)
    electron = download(
        f"https://github.com/electron/electron/releases/download/v45.8.2/{ELECTRON}",
        ELECTRON, "995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3")
    node = download(
        "https://nodejs.org/dist/v22.24.0/win-x64/node.exe",
        "node-v22.24.0.exe", "f691be7921d1e32d13307f3ed4ef16958d2ea36b69586c5a51043cbd220ca825")
    license_file = download(
        "https://raw.githubusercontent.com/nodejs/node/v22.24.0/LICENSE",
        "node-v22.24.0.txt", "c738ae413cf561f174e34f6961f8ca458aae2369a73640dda6234c629b98bcc4")
    with tempfile.TemporaryDirectory(dir=DIST) as temp:
        base = Path(temp) / "LimitDeck"
        with ZipFile(electron) as archive:
            archive.extractall(base)
        (base / "electron.exe").rename(base / "LimitDeck.exe")
        (base / "resources/default_app.asar").unlink(missing_ok=True)
        app = base / "resources/app"
        (app / "runtime").mkdir(parents=True)
        shutil.copyfile(node, app / "runtime/node.exe")
        shutil.copyfile(license_file, app / "runtime/LICENSE.txt")
        for folder in ["generated", "public", "licenses", "mobile", "windows"]:
            shutil.copytree(ROOT / folder, app / folder)
        for module in ROOT.glob("*.mjs"):
            if not module.name.startswith("tests"):
                shutil.copyfile(module, app / module.name)
        shutil.copytree(ROOT / "providers", app / "providers", ignore=shutil.ignore_patterns("*.test.mjs"))
        shutil.copyfile(ROOT / "LICENSE", app / "LICENSE")
        package = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
        package = {k: package[k] for k in ["name", "main", "version", "license"]}
        (app / "package.json").write_text(json.dumps(package), encoding="utf-8")
        if shutil.which("makensis"):
            removals = Path(temp) / "remove.nsh"
            with removals.open("w", encoding="utf-8") as out:
                for path in sorted(base.rglob("*"), reverse=True):
                    relative = path.relative_to(base).as_posix().replace("/", "\\")
                    command = "RMDir" if path.is_dir() else "Delete"
                    print(f'{command} "$INSTDIR\\{relative}"', file=out)
            subprocess.run([
                "makensis", "-V2", f"-DVERSION={package['version']}", f"-DSOURCE={base}",
                f"-DREMOVALS={removals}", f"-DOUTPUT={DIST / 'LimitDeck-Setup.exe'}",
                str(ROOT / "scripts/windows-installer.nsi")], check=True)
            print("Built dist/LimitDeck-Setup.exe")
        shutil.make_archive(str(DIST / "LimitDeck-Windows"), "zip", temp, "LimitDeck")
    print("Built dist/LimitDeck-Windows.zip")


if __name__ == "__main__":
    build()
