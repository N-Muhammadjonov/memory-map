"""Stage an isolated native QA build from verified application bytecode.

Original editable modules are still being recovered. This is not a source
release and never disables the normal source-readiness or publication gate.
The archived modules are from the application's own prior V54 installer;
no external native libraries, fonts, personal vaults or service configuration.
"""
from pathlib import Path
from hashlib import sha256
from zipfile import ZipFile
import base64
import dis
import importlib.util
import json
import marshal
import re
import sys
from types import CodeType

ROOT = Path(__file__).resolve().parents[1]
RECOVERY = ROOT / "runtime-recovery"
ARCHIVE = RECOVERY / "v54-runtime.zip"
EXPECTED = "8e16c9033da53b7946c91bc4a5f4083e31a14daf9c723ef28e7eb6f0cefa44a1"


def verified_modules():
    # Require the exact current candidate web files before staging bytecode.
    from check_v54_release_source import WEB
    for name, expected in WEB.items():
        assert sha256((ROOT / "web" / name).read_bytes()).hexdigest() == expected, name
    assert sha256((ROOT / "web/vendor/three-gltf.js").read_bytes()).hexdigest() == "f29d29c471f992f241b6995d2343a8cad07f7d6d3043845392e6b60c75b0d402"
    manifest = json.loads((RECOVERY / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["python"] == "3.12" and manifest["magic"] == "cb0d0d0a"
    assert manifest["archive_sha256"] == EXPECTED
    assert sha256(ARCHIVE.read_bytes()).hexdigest() == EXPECTED
    files = manifest["files"]
    assert len(files) == 56 and "build_config.pyc" not in files
    with ZipFile(ARCHIVE) as archive:
        assert len(archive.namelist()) == len(files) and set(archive.namelist()) == set(files)
        result = {}
        for name, digest in files.items():
            assert re.fullmatch(r"(?:[a-zA-Z_][a-zA-Z_0-9]*/)*[a-zA-Z_][a-zA-Z_0-9]*\.pyc", name)
            assert archive.getinfo(name).file_size < 2_000_000
            data = archive.read(name)
            assert data[:4] == bytes.fromhex(manifest["magic"])
            assert sha256(data).hexdigest() == digest, name
            result[name] = data
    return result


def imports_in(code):
    for item in dis.get_instructions(code):
        if item.opname == "IMPORT_NAME" and isinstance(item.argval, str) and item.argval:
            yield item.argval
    for value in code.co_consts:
        if isinstance(value, CodeType):
            yield from imports_in(value)


def stage():
    assert sys.version_info[:2] == (3, 12), "QA requires CPython 3.12"
    assert importlib.util.MAGIC_NUMBER == bytes.fromhex("cb0d0d0a")
    # Keep the normal release checkout untouched outside the explicitly selected
    # disposable candidate runner.
    assert "--apply-qa" in sys.argv, "Use --apply-qa only in the recovery QA checkout"
    modules = verified_modules()
    imports = set()
    for name, data in modules.items():
        code = marshal.loads(data[16:])
        assert isinstance(code, CodeType)
        imports.update(imports_in(code))
        imports.add(name.removesuffix(".pyc").removesuffix("/__init__").replace("/", "."))
    for name, data in modules.items():
        dest = ROOT / name.removesuffix("c")
        dest.parent.mkdir(parents=True, exist_ok=True)
        payload = base64.b64encode(data).decode("ascii")
        wrapper = (
            "# Verified V54 runtime recovery wrapper; not original editable source.\n"
            "import base64 as _mm_b64, hashlib as _mm_hash, marshal as _mm_marshal\n"
            "import importlib.util as _mm_util, sys as _mm_sys\n"
            f"_mm_data = _mm_b64.b64decode({payload!r}, validate=True)\n"
            f"if _mm_sys.version_info[:2] != (3, 12) or _mm_data[:4] != _mm_util.MAGIC_NUMBER or _mm_hash.sha256(_mm_data).hexdigest() != {sha256(data).hexdigest()!r}:\n"
            "    raise RuntimeError('Incompatible or damaged application runtime')\n"
            "exec(_mm_marshal.loads(_mm_data[16:]), globals())\n"
        )
        if name == "app.pyc":
            # The installed binary calls the integration at main(); direct API
            # imports (test fixtures and mobile host) require the same setup.
            wrapper += "\nif __name__ != '__main__':\n    from ribbon_integration import install as _mm_install\n    _mm_install(_mm_sys.modules[__name__])\n"
        compile(wrapper, str(dest), "exec")
        dest.write_text(wrapper, encoding="utf-8")
    (ROOT / ".v54-recovered-imports.json").write_text(json.dumps(sorted(imports)), encoding="utf-8")
    # Use platform-native wheels, never the extracted macOS shared libraries.
    req = ROOT / "requirements.txt"
    requirements = req.read_text(encoding="utf-8")
    pins = ("Pillow==13.0.0", "pyphen==0.17.2", "pypdfium2==5.13.0")
    req.write_text(requirements.rstrip() + "\n" + "".join(pin + "\n" for pin in pins
                   if pin not in requirements.splitlines()), encoding="utf-8")
    spec = ROOT / "xotira.spec"
    s = spec.read_text(encoding="utf-8")
    anchor = 'hidden = collect_submodules("cryptography.hazmat.primitives.kdf") + ["yaml"]'
    assert s.count(anchor) == 1
    s = s.replace(anchor, anchor + '\nimport json\nfrom pathlib import Path\nhidden += json.loads(Path(".v54-recovered-imports.json").read_text())')
    if 'hidden += collect_submodules("pypdfium2")' not in s:
        s = s.replace(anchor, anchor + '\nhidden += collect_submodules("pypdfium2")')
    anchor = ' + voice_data,\n    binaries=voice_binaries,'
    if 'collect_data_files("pypdfium2_raw")' not in s:
        assert s.count(anchor) == 1
        s = s.replace(anchor, ' + voice_data + collect_data_files("pyphen") + collect_data_files("pypdfium2_raw") + copy_metadata("pypdfium2"),\n    binaries=voice_binaries + collect_dynamic_libs("pypdfium2_raw"),')
    spec.write_text(s, encoding="utf-8")
    if "--android" in sys.argv:
        gradle = ROOT / "android/app/build.gradle"
        s = gradle.read_text(encoding="utf-8")
        anchor = 'install("cmudict==1.1.3")'
        if 'install("pypdfium2==5.13.0")' not in s:
            assert s.count(anchor) == 1
            s = s.replace(anchor, anchor + '; install("Pillow==11.0.0"); install("pyphen==0.17.2"); install("pypdfium2==5.13.0"); options("--find-links", rootProject.file("pdf-wheels").absolutePath)')
        gradle.write_text(s, encoding="utf-8")
    print(f"Verified and staged {len(modules)} application modules for isolated native QA")


if __name__ == "__main__":
    if "--verify-only" in sys.argv:
        print(f"Verified {len(verified_modules())} archived modules; no code executed.")
    else:
        stage()
