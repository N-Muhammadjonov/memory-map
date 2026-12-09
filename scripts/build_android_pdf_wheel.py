"""Cross-build the missing Android x86_64 wheel from the pinned upstream release.

The arm64 wheel remains the official published wheel. Both use the same
PDFium build; never relabel a desktop or arm64 shared library.
"""
import hashlib
import os
from pathlib import Path
import struct
import subprocess
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
WHEELS = ROOT / "android/pdf-wheels"
VERSION = "5.13.0"
PDFIUM_BUILD = "7999"
WHEELS.mkdir(parents=True, exist_ok=True)
env = dict(os.environ, PDFIUM_PLATFORM="android_x64:" + PDFIUM_BUILD)
subprocess.run(
    [sys.executable, "-m", "pip", "wheel", "--no-deps", "--no-cache-dir",
     "--no-binary=pypdfium2", "--wheel-dir", str(WHEELS), "pypdfium2==" + VERSION],
    env=env, check=True,
)
wheel = WHEELS / f"pypdfium2-{VERSION}-py3-none-android_23_x86_64.whl"
if not wheel.is_file():
    raise RuntimeError(f"Expected Android x86_64 wheel is missing: {wheel.name}")
with zipfile.ZipFile(wheel) as archive:
    if archive.testzip() is not None:
        raise RuntimeError("Corrupt wheel")
    libraries = [name for name in archive.namelist() if name.endswith("/libpdfium.so")]
    if len(libraries) != 1:
        raise RuntimeError("Wheel must contain exactly one PDFium shared library")
    library = archive.read(libraries[0])
    if library[:6] != b"\x7fELF\x02\x01" or struct.unpack_from("<H", library, 18)[0] != 62:
        raise RuntimeError("PDFium library is not a little-endian x86_64 ELF64 binary")
    metadata = archive.read(next(name for name in archive.namelist() if name.endswith(".dist-info/WHEEL")))
    if b"Tag: py3-none-android_23_x86_64" not in metadata:
        raise RuntimeError("Wheel does not declare the Android x86_64 target")
print(f"Verified {wheel.name}; SHA-256 {hashlib.sha256(wheel.read_bytes()).hexdigest()}")
