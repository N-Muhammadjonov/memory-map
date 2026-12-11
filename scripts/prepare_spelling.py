"""Stage unmodified upstream Hunspell data with pinned hashes and license notices."""
from __future__ import annotations

from hashlib import sha256
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "spell-dictionaries"
GB = "https://raw.githubusercontent.com/wooorm/dictionaries/8cfea406b505e4d7df52d5a19bce525df98c54ab/dictionaries/en-GB/"
FILES = {
    "en_GB.aff": (GB + "index.aff", "8ae1f19d4840d957728ad90555d5a8dff6cc5c046279c95ff0c00fc0a0136c7b"),
    "en_GB.dic": (GB + "index.dic", "869fe17ba4ee4b5401c60a666ee2d6a3dcc237f460b7294435df1cc6a799aa57"),
    "en_GB-LICENSE.txt": (GB + "license", "81b644347b40804c25811267efbea024a30b2bb1642fefa9c9c50f7b0bbcb67f"),
}


def prepare() -> None:
    TARGET.mkdir(exist_ok=True)
    # Remove only obsolete generated dictionary files from an earlier V55 build.
    for obsolete in ("uz_UZ.aff", "uz_UZ.dic", "uz_UZ-LICENSE.txt"):
        (TARGET / obsolete).unlink(missing_ok=True)
    for name, (url, digest) in FILES.items():
        path = TARGET / name
        if path.is_file() and sha256(path.read_bytes()).hexdigest() == digest:
            continue
        with urlopen(url, timeout=45) as response:
            data = response.read(3_000_000)
        if sha256(data).hexdigest() != digest:
            raise RuntimeError(f"Unexpected checksum for {name}")
        temporary = path.with_suffix(path.suffix + ".tmp")
        temporary.write_bytes(data)
        temporary.replace(path)
    (TARGET / "SOURCES.txt").write_text(
        "This folder contains unmodified, independently replaceable Hunspell data files.\n"
        "The upstream license for each dictionary is included with the corresponding files.\n\n"
        + "\n".join(f"{name}\n{url}\nSHA-256 {digest}\n" for name, (url, digest) in FILES.items())
,
        encoding="utf-8",
    )


if __name__ == "__main__":
    prepare()
    print("English spelling data verified.")
