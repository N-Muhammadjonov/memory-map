"""Verify V55 release source and packaging metadata without relying on recovered bytecode."""
from pathlib import Path
import re
import sys

from check_v54_release_source import BACKEND, ROOT


def verify(root: Path) -> list[str]:
    failures = []
    for name in BACKEND:
        path = root / name
        if not path.is_file():
            failures.append(f"Missing editable backend source: {name}")
            continue
        source = path.read_bytes()
        if b"Verified V54 runtime recovery wrapper" in source:
            failures.append(f"Recovered runtime wrapper is not editable source: {name}")
        try:
            compile(source, name, "exec")
        except (SyntaxError, ValueError) as error:
            failures.append(f"Invalid backend source: {name}: {error}")
    for name, patterns in {
        "telemetry.py": (r'^VERSION = "v55"$',),
        "android/app/build.gradle": (r"versionCode\s+55\b", r"versionName\s+'55\.0'"),
        "xotira.spec": (r"filevers=\(55, 0, 0, 0\)", r"prodvers=\(55, 0, 0, 0\)", r'version="55\.0"', r'"CFBundleVersion": "55"'),
    }.items():
        contents = (root / name).read_text(encoding="utf-8")
        for pattern in patterns:
            if re.search(pattern, contents, re.M) is None:
                failures.append(f"Incorrect V55 metadata in {name}: {pattern}")
    for name in ("tests/test_v54_api_integration.py", "tests/test_v55_spelling.py",
                 "tests/test_v55_editor.mjs", "tests/browser/editor_v55.cjs"):
        if not (root / name).is_file():
            failures.append(f"Missing release regression suite: {name}")
    return failures


if __name__ == "__main__":
    errors = verify(ROOT)
    if errors:
        print("V55 source readiness is blocked.", file=sys.stderr)
        for error in errors:
            print(f"- {error}", file=sys.stderr)
        sys.exit(1)
    print("V55 source and packaging metadata verified.")
