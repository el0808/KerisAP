"""Assemble offline notices from the pinned dependencies used by this build."""
from collections import defaultdict
import json
from pathlib import Path
import subprocess

root = Path(__file__).resolve().parents[1]
front = root / "frontend"
sections = defaultdict(list)

def include(folder, label):
    for path in sorted(folder.iterdir()):
        if path.is_file() and path.name.lower().startswith(("license", "licence", "copying", "notice")):
            sections[path.read_text(encoding="utf-8", errors="replace").strip()].append(label)

include(root / "device/vendor/squire", "Squire 0.13.0 · MIT · 1ad498f")
for name, package in json.loads((front / "package-lock.json").read_text())["packages"].items():
    if name and not package.get("dev"):
        include(front / name, f"{name.split('node_modules/')[-1]} {package['version']} · {package.get('license','')}")

arch = subprocess.check_output(["rustc", "-vV"], text=True).split("host: ")[1].splitlines()[0]
packages = json.loads(subprocess.check_output([
    "cargo", "metadata", "--format-version", "1", "--locked", "--offline",
    "--filter-platform", arch, "--manifest-path", root / "bridge/Cargo.toml"
]))["packages"]
for package in packages:
    if not package["source"]:
        continue
    name, version = package["name"], package["version"]
    folder = Path(package["manifest_path"]).parent
    label = f"{name} {version} · {package['license']}"
    if name.startswith("uniffi"):
        sections["Mozilla Public License 2.0 · https://mozilla.org/MPL/2.0/\n"
                 "Unmodified UniFFI source available from the versioned crates below."].append(
                     f"{label} · https://crates.io/crates/{name}/{version}")
    else:
        include(folder, label)
    if name == "hidapi":
        sections[(folder / "etc/hidapi/LICENSE-bsd.txt").read_text()].append("HIDAPI · BSD")

text = ["KERIS AP · Internal build. See NOTICE.txt for the typeface notices."]
for notice, labels in sections.items():
    text.append("\n".join(sorted(set(labels))) + "\n\n" + notice)
(front / "dist/THIRD-PARTY.txt").write_text("\n\n-----\n\n".join(text))
