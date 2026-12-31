"""Verify the two distributable files against the exact signed application."""
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
import os
import plistlib
import subprocess
import sys
from verify_package import verify


def files(app):
    return {f.relative_to(app): sha256(f.read_bytes()).hexdigest()
            for f in app.rglob('*') if f.is_file()}


def check(app, folder):
    info = plistlib.loads((app / 'Contents/Info.plist').read_bytes())
    name = 'KerisAP-v' + info['CFBundleShortVersionString'] + '-macOS-arm64'
    image, archive = [folder / (name + suffix) for suffix in ('.dmg', '.zip')]
    if not image.is_file() or not archive.is_file():
        sys.exit('Missing DMG or ZIP for ' + name)
    digest = ''.join(sha256(p.read_bytes()).hexdigest() + '  ' + p.name + '\n'
                     for p in (image, archive))
    if digest != (folder / 'SHA256SUMS').read_text():
        sys.exit('Checksum list does not match release assets')
    verify(app)
    expected = files(app)
    with TemporaryDirectory(prefix='keris-install-') as temp:
        work = Path(temp)
        subprocess.run(['ditto', '-x', '-k', archive, work / 'unpacked'], check=True)
        subprocess.run(['hdiutil', 'verify', '-quiet', image], check=True)
        disk = work / 'disk'
        disk.mkdir()
        subprocess.run(['hdiutil','attach','-quiet','-readonly','-nobrowse','-noautoopen',
                        '-mountpoint',disk,image],check=True)
        try:
            link = disk / 'Applications'
            if not link.is_symlink() or os.readlink(link) != '/Applications':
                sys.exit('Missing Applications link')
            if (disk / '.VolumeIcon.icns').read_bytes() != (app / 'Contents/Resources/KerisAP.icns').read_bytes():
                sys.exit('Unexpected disk icon')
            for candidate in [disk / app.name, work / 'unpacked' / app.name]:
                if candidate.is_symlink() or files(candidate) != expected:
                    sys.exit(f'Application changed in transit: {candidate}')
                subprocess.run(['codesign', '--verify', '--strict', '--deep', candidate], check=True)
                verify(candidate)
        finally:
            subprocess.run(['hdiutil','detach','-quiet',disk],check=True)
    print('PASS mounted DMG, Applications link, ZIP, app signatures, identical contents and checksums')


if __name__ == '__main__':
    check(Path(sys.argv[1]),Path(sys.argv[2]))
