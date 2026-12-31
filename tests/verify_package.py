"""Offline acceptance of the app delivered to another directory on the same Mac."""
from pathlib import Path
import os
import plistlib
import subprocess
import sys
import tempfile

def verify(app: Path) -> None:
    with tempfile.TemporaryDirectory(prefix="KERIS AP 本地安装 ") as scratch:
        dest = Path(scratch) / "KERIS AP.app"
        if not app.is_dir():
            raise SystemExit(f"Missing application bundle: {app}")
        subprocess.run(["ditto", app, dest],check=True)
        subprocess.run(["codesign", "--verify", "--strict", "--deep", dest],check=True)
        contents = dest / "Contents"
        with (contents / "Info.plist").open("rb") as stream:
            info = plistlib.load(stream)
        if not info.get("LSUIElement"):
            raise SystemExit("Package must support menu-bar startup")
        icon = contents / "Resources/KerisAP.icns"
        if info.get("CFBundleIconFile") != icon.name or icon.read_bytes()[:4] != b"icns":
            raise SystemExit("Missing or invalid application icon")
        for name in [info["CFBundleExecutable"], "keris-probe"]:
            binary = contents / "MacOS" / name
            if not os.access(binary,os.X_OK):
                raise SystemExit(f"Not an executable: {name}")
            payload = binary.read_bytes()
            if any(prefix in payload for prefix in (b"/Users/", b"/private/var/folders/")):
                raise SystemExit(f"Personal build paths found in {name}")
        if not (contents / "Resources/Web/index.html").is_file():
            raise SystemExit("Missing bundled settings page")
        web = contents / "Resources/Web"
        for asset in ("app.js", "app.css", "NOTICE.txt", "THIRD-PARTY.txt"):
            if not (web / asset).is_file():
                raise SystemExit(f"Missing resource: {asset}")
        notices = (web / "THIRD-PARTY.txt").read_text()
        for attribution in ("Daniel Draes", "vue 3.", "pinia 3.", "uniffi 0.", "HIDAPI"):
            if attribution not in notices:
                raise SystemExit(f"Missing attribution: {attribution}")
        print("PASS relocated, signed app with native launcher, UI and probe")

if __name__ == "__main__":
    verify(Path(sys.argv[1] if len(sys.argv)>1 else ".build/KerisAP.app"))
