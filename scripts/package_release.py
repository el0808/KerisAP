"""Create local DMG and ZIP assets from a verified Apple Silicon build."""
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
import argparse
import plistlib
import subprocess
import sys

from dmgbuild import build_dmg

root = Path(__file__).resolve().parents[1]


def package(output):
    app = (root / '.build/KerisAP.app').resolve(strict=True)
    info = plistlib.loads((app / 'Contents/Info.plist').read_bytes())
    version = info['CFBundleShortVersionString']
    if not (app / 'Contents/Resources/advanced.json').is_file():
        sys.exit('Build the interactive package before creating a release')
    for name in ('KerisAP', 'keris-probe'):
        binary = app / 'Contents/MacOS' / name
        subprocess.run(['lipo', binary, '-verify_arch', 'arm64'], check=True)
    subprocess.run([sys.executable, root / 'tests/verify_package.py', app], check=True)
    output.mkdir(parents=True, exist_ok=False)
    with TemporaryDirectory(prefix='keris-art-') as art:
        subprocess.run(['node', root / 'scripts/render-installer.mjs', art], check=True)
        prefix = f'KerisAP-v{version}-macOS-arm64'
        image, archive = [output / (prefix + suffix) for suffix in ('.dmg', '.zip')]
        build_dmg(str(image), f'KERIS AP {version}', settings={
            'format': 'UDZO',
            'files': [str(app)],
            'symlinks': {'Applications': '/Applications'},
            'icon': str(app / 'Contents/Resources/KerisAP.icns'),
            'background': str(Path(art) / 'Install.png'),
            'window_rect': ((140, 130), (664, 416)),
            'icon_size': 120,
            'text_size': 14,
            'icon_locations': {'KerisAP.app': (165, 209), 'Applications': (499, 209)},
            # SetFile -a E writes FinderInfo on the signed app and invalidates strict verification.
            'hide_extensions': [],
        })
        subprocess.run(['ditto', '-c', '-k', '--keepParent', app, archive], check=True)
        sums = ''.join(sha256(file.read_bytes()).hexdigest() + '  ' + file.name + '\n'
                       for file in (image, archive))
        (output / 'SHA256SUMS').write_text(sums, encoding='utf-8')
    subprocess.run([sys.executable, root / 'tests/verify_release.py', app, output], check=True)
    print(sums, end='')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path, help='New directory for release assets')
    package(parser.parse_args().folder.resolve())
