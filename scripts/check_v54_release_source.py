"""Fail closed if a V54 release checkout still contains older application code.

The reference hashes are from the final V54 Relationships QA candidate.
If a platform-specific port intentionally changes a file, review and update
the reference only with the corresponding integration regression tests.
"""
from hashlib import sha256
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
REFERENCE = "94049696cffa7182c142f5b22de63ef73060617afd2b7aeb3c12f71b37311daf"
WEB = {
    "spelling.js": "ef1918855c1d665092f620865a774498eb3ef9c6312ae602127d8137b98b20fe",
    "trash-drop.js": "550237e001d241647210e324aa556d4e1046d6b74172f89eb80d6525f9f7294d",
    "app.js": "4afcbdb0e071aff7cedf77b9f0087cbb20d91df6cba844ee56fd3ab3ac5eac23",
    "folder.js": "0d5619d35a1969841699ef37a066fd24ba1adfdfc22966a42a3385f2ccd71a4a",
    "graph.js": "925b96305ae98164cb63c9d8d12ed686b1bd1bb4d4e75bb40387290c5a9e28d6",
    "index.html": "b2128bea73744e91253197b863bf2ce81adc6d03adebf09ca884dc6f3557f249",
    "styles.css": "b495f4ac46ae49adf25dcdcf3aa2dd469a284aec6b04c663646b4bc8e356e2b7",
    "notion-editor.js": "5e95be6796fd0ac6e71af4e201b37014181c0f56211c483747dfaa1a94e4e951",
    "note-tools.js": "7faefe9f66cbae5a2f999d3781d7786843923275f47e6131e37a22595c99e1db",
    "shape-recognition.js": "730ba01dcb5f47705e75312904f2734d28250f5e6b9b80e6f85cacdb82f0d0e0",
}
BACKEND = (
    "app.py", "vault.py", "vault_links.py", "folder_management.py", "sidebar_order.py",
    "ribbon_integration.py", "note_ribbon_compat.py", "word_numbering.py",
    "document_edit.py", "note_export.py", "word_objects.py", "word_3d.py",
    "word_diagrams.py", "pdf_content.py", "pdf_forms.py", "print_layout.py",
)
VERSION_FILES = {
    "telemetry.py": (r'^VERSION = "v54"$',),
    "android/app/build.gradle": (r"versionCode\s+54\b", r"versionName\s+['\"]54\.0['\"]"),
    "xotira.spec": (r"filevers=\(54, 0, 0, 0\)", r"prodvers=\(54, 0, 0, 0\)", r'version="54\.0"', r'"CFBundleVersion": "54"'),
}


def check(root):
    failures = []
    for name, expected in WEB.items():
        path = root / "web" / name
        if not path.is_file():
            failures.append(f"Missing web/{name}")
        elif sha256(path.read_bytes()).hexdigest() != expected:
            failures.append(f"Reference mismatch: web/{name}")
    for name in BACKEND:
        path = root / name
        if not path.is_file():
            failures.append(f"Missing editable backend source: {name}")
        else:
            try:
                compile(path.read_bytes(), name, "exec")
            except (SyntaxError, ValueError) as error:
                failures.append(f"Invalid backend source: {name}: {error}")
    for name, patterns in VERSION_FILES.items():
        path = root / name
        content = path.read_text(encoding="utf-8") if path.is_file() else ""
        for pattern in patterns:
            if not re.search(pattern, content, re.M):
                failures.append(f"Incorrect V54 metadata: {name}: {pattern}")
    # The QA installer used compatibility adapters over recovered runtime
    # modules. A source build must explicitly integrate those adapters or
    # equivalent source-level implementations and prove this with real API
    # regressions, rather than merely copying the frontend.
    integration = root / "tests" / "test_v54_api_integration.py"
    if not integration.is_file():
        failures.append("Missing real V54 API integration regression suite")
    for name in ("tests/test_v54_sidebar_order.py", "tests/browser/sidebar_v54.py"):
        if not (root / name).is_file():
            failures.append(f"Missing sidebar regression: {name}")
    if not (root / "tests/browser/motion_v54.py").is_file():
        failures.append("Missing spelling and camera motion regression suite")
    if not (root / "tests/browser/ui_v54.py").is_file():
        failures.append("Missing V54 overlay, caret and ribbon regression suite")
    return failures


if __name__ == "__main__":
    failures = check(ROOT)
    if failures:
        print("V54 source readiness: BLOCKED", file=sys.stderr)
        for failure in failures:
            print(f"- {failure}", file=sys.stderr)
        sys.exit(1)
    print("V54 source inventory and metadata verified; native tests still required.")
