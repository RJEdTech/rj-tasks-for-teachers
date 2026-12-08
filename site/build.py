"""Builds the RJ Tasks for Teachers homepage into docs/ (served by GitHub Pages).

  npm run build && python3 site/build.py

Runs by itself: .github/workflows/homepage.yml rebuilds docs/ whenever the
version in package.json changes on main (main is merged after the store approves).

Packages build/ as docs/downloads/rj-tasks-for-teachers-<version>.zip, writes
SHA256SUMS.txt, and fills index.html and privacy.html from the templates.
"""
import hashlib, json, os, re, sys, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from illustrations import ILL_DOWNLOAD, ILL_EXTRACT, ILL_ADDRESS, ILL_DEVMODE, ILL_LOAD, ILL_PIN  # noqa: E402

VERSION = json.load(open(os.path.join(ROOT, "package.json")))["version"]

def _updated():
    """Same version as the live page: keep its date. New version: today (Denver).
    So nobody has to remember to change it."""
    if os.environ.get("RJ_UPDATED"):
        return os.environ["RJ_UPDATED"]
    try:
        old = open(os.path.join(ROOT, "docs", "index.html"), encoding="utf-8").read()
        m = re.search(r"<dt>Version</dt><dd>([\d.]+)</dd>\s*<dt>Updated</dt><dd>([^<]+)</dd>", old)
        if m and m.group(1) == VERSION:
            return m.group(2)
    except FileNotFoundError:
        pass
    from datetime import datetime
    from zoneinfo import ZoneInfo
    d = datetime.now(ZoneInfo("America/Denver"))
    return f"{d:%B} {d.day}, {d.year}"


UPDATED = _updated()
ZIP = f"rj-tasks-for-teachers-{VERSION}.zip"
FOLDER = f"rj-tasks-for-teachers-{VERSION}"
FORM_URL = ("https://forms.cloud.microsoft/Pages/ResponsePage.aspx?"
            "id=4SwuQZc-CEClZjjFdYLisQzihhIB-7hPp9L3AOSeJONUMFQ0SlRPSTgwQkJCWDM4SkEzNzFPRFZDUi4u")
DOCS = os.path.join(ROOT, "docs")
DL = os.path.join(DOCS, "downloads")
BUILD = os.path.join(ROOT, "build")

manifest = json.load(open(os.path.join(BUILD, "manifest.json")))
assert manifest["version"] == VERSION, "build/ is stale: run npm run build"

os.makedirs(DL, exist_ok=True)
KEEP = {"rj-tasks-for-teachers-1.5.1.zip"}  # older download kept on purpose
for f in os.listdir(DL):
    if f.endswith(".zip") and f != ZIP and f not in KEEP:
        os.remove(os.path.join(DL, f))
zpath = os.path.join(DL, ZIP)
with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
    for name in sorted(os.listdir(BUILD)):
        if name.startswith("."):
            continue
        info = zipfile.ZipInfo(name, date_time=(2026, 10, 22, 0, 0, 0))  # reproducible zip
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = 0o644 << 16
        z.writestr(info, open(os.path.join(BUILD, name), "rb").read())
SHA256 = hashlib.sha256(open(zpath, "rb").read()).hexdigest()
sums = {f: hashlib.sha256(open(os.path.join(DL, f), "rb").read()).hexdigest()
        for f in sorted(os.listdir(DL)) if f.endswith(".zip")}
open(os.path.join(DL, "SHA256SUMS.txt"), "w").write("".join(f"{h}  {f}\n" for f, h in sums.items()))
size_kb = round(os.path.getsize(zpath) / 1024)


def teacherize(svg):
    svg = re.sub(r"RJ Tasks for Students  \d+\.\d+\.\d+", f"RJ Tasks for Teachers  {VERSION}", svg)
    svg = svg.replace("RJ Tasks for Students", "RJ Tasks for Teachers")
    svg = svg.replace("rjedtech.github.io/rj-tasks-site", "rjedtech.github.io/rj-tasks-for-teachers")
    return re.sub(r"rj-tasks-(for-students-)?\d+\.\d+\.\d+", FOLDER, svg)


fills = {
    "{{ILL_DOWNLOAD}}": ILL_DOWNLOAD, "{{ILL_EXTRACT}}": ILL_EXTRACT, "{{ILL_ADDRESS}}": ILL_ADDRESS,
    "{{ILL_DEVMODE}}": ILL_DEVMODE, "{{ILL_LOAD}}": ILL_LOAD, "{{ILL_PIN}}": ILL_PIN,
}
fills = {k: teacherize(v) for k, v in fills.items()}
fills.update({"{{VERSION}}": VERSION, "{{UPDATED}}": UPDATED, "{{ZIP}}": ZIP, "{{FOLDER}}": FOLDER,
              "{{ZIPKB}}": str(size_kb), "{{SHA256}}": SHA256, "{{FORM_URL}}": FORM_URL.replace("&", "&amp;")})

for src, dst in (("template.html", "index.html"), ("privacy.html", "privacy.html")):
    html = open(os.path.join(HERE, src)).read()
    for k, v in fills.items():
        html = html.replace(k, v)
    assert "{{" not in html, f"unfilled placeholder in {src}"
    open(os.path.join(DOCS, dst), "w").write(html)
    print(dst, len(html), "bytes")
print(ZIP, size_kb, "KB", SHA256)
