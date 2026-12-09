"""Refresh the already-published V54 preview only after the native matrix passes."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

REPO = os.environ["GITHUB_REPOSITORY"]
BASE = f"repos/{REPO}"
SHA = os.environ["GITHUB_SHA"]
OLD = os.environ["EXPECTED_OLD_SHA"]
RID = int(os.environ["EXPECTED_RELEASE_ID"])
TAG = "v54-preview"
BRANCH = "qa/v54-recovered-runtime"
SHORT = SHA[:12]
GROUPS = {
    "MemoryMap-windows-x64": ["MemoryMap-windows-x64.exe"],
    "MemoryMap-macos-arm64": ["MemoryMap-macos-arm64.bin", "MemoryMap-macos-arm64.dmg"],
    "MemoryMap-macos-x64": ["MemoryMap-macos-x64.bin", "MemoryMap-macos-x64.dmg"],
    "MemoryMap-linux-arm64": ["MemoryMap-linux-arm64.bin", "MemoryMap-linux-arm64.tar.gz"],
    "MemoryMap-linux-x64": ["MemoryMap-linux-x64.bin", "MemoryMap-linux-x64.tar.gz"],
    "MemoryMap-android-QA": ["MemoryMap-android-QA.apk"],
}
NAMES = {name for files in GROUPS.values() for name in files} | {"SHA256SUMS.txt"}

def gh(*args, capture=True):
    result = subprocess.run(["gh", *args], check=True, text=True,
                            stdout=subprocess.PIPE if capture else None)
    return result.stdout

def api(path, method="GET", **data):
    args = ["api", "--method", method, f"{BASE}/{path}"]
    for key, value in data.items():
        if isinstance(value, bool):
            args.extend(["-F", f"{key}={str(value).lower()}"])
        else:
            args.extend(["-f", f"{key}={value}"])
    raw = gh(*args)
    return json.loads(raw) if raw else None

def digest(path):
    with path.open("rb") as stream:
        return "sha256:" + hashlib.file_digest(stream, "sha256").hexdigest()

def assets():
    rows = api(f"releases/{RID}/assets?per_page=100")
    return {row["name"]: row for row in rows}

def release():
    result = api(f"releases/{RID}")
    assert result["tag_name"] == TAG and result["prerelease"] and not result["draft"]
    return result

def tag_sha():
    return api(f"git/ref/tags/{TAG}")["object"]["sha"]

def branch_sha():
    return api(f"git/ref/heads/{BRANCH}")["object"]["sha"]

def rename(asset, name):
    api(f"releases/assets/{asset['id']}", "PATCH", name=name)

def remove(asset):
    api(f"releases/assets/{asset['id']}", "DELETE")

def verify_asset(row, path):
    assert row["state"] == "uploaded", row["name"]
    assert row["size"] == path.stat().st_size > 0, row["name"]
    assert row["digest"] == digest(path), row["name"]

def main():
    root = Path(sys.argv[1])
    assert branch_sha() == SHA, "Refusing to publish a superseded build."
    original = release()
    previous = assets()
    assert tag_sha() == OLD, "Existing preview revision changed; review before replacing."
    assert set(previous) == NAMES, "Existing release inventory changed."
    assert set(p.name for p in root.iterdir()) == set(GROUPS)
    with tempfile.TemporaryDirectory(prefix="refresh-v54-") as tmp:
        stage = Path(tmp)
        files = {}
        for group, names in GROUPS.items():
            directory = root / group
            assert {p.name for p in directory.iterdir()} == set(names), group
            for name in names:
                path = directory / name
                assert path.is_file() and path.stat().st_size > 10000, name
                files[name] = path
        sums = stage / "SHA256SUMS.txt"
        sums.write_text("".join(f"{digest(files[name])[7:]}  {name}\n" for name in sorted(files)), encoding="utf-8")
        files[sums.name] = sums
        incoming = {name: f"incoming-{SHORT}--{name}" for name in files}
        backups = {name: f"previous-{SHORT}--{name}" for name in files}
        for name, source in files.items():
            os.link(source, stage / incoming[name])
        swapped = False
        try:
            # Stage and check every new asset before changing any canonical name.
            gh("release", "upload", TAG, "--repo", REPO,
               *(str(stage / incoming[n]) for n in sorted(files)), capture=False)
            staged = assets()
            for name, source in files.items():
                verify_asset(staged[incoming[name]], source)
            assert branch_sha() == SHA and tag_sha() == OLD
            assert all(staged[name]["id"] == previous[name]["id"] for name in NAMES)
            swapped = True
            for name in sorted(files):
                rename(previous[name], backups[name])
            for name in sorted(files):
                rename(staged[incoming[name]], name)
            # The same existing preview tag advances to the tested revision.
            api(f"git/refs/tags/{TAG}", "PATCH", sha=SHA, force=False)
            body = original["body"]
            body = body.replace(OLD, SHA)
            body = body.replace("and six browser regression suites", "and browser regression suites")
            body += ("\n\n### V54 interface maintenance\n"
                     "- Sidebar scrollbar clearance for folder and favorites controls.\n"
                     "- Checklist cursor stays in task text; checked and empty rows remain editable.\n"
                     "- Ribbon and note scroll independently at compact window sizes.\n"
                     "- Chromium and macOS WebKit regressions are included in the native verification.\n\n"
                     f"Verified maintenance run: https://github.com/{REPO}/actions/runs/{os.environ['GITHUB_RUN_ID']}\n")
            api(f"releases/{RID}", "PATCH", body=body)
            final = assets()
            assert tag_sha() == SHA and release()["body"] == body
            for name, source in files.items():
                verify_asset(final[name], source)
            assert set(final) == NAMES | set(backups.values())
        except BaseException:
            # Undo a partial rename; the original assets were never deleted.
            current = assets()
            for name in sorted(files):
                row = current.get(name)
                if row and row["id"] != previous[name]["id"]:
                    rename(row, incoming[name])
            if swapped:
                current = assets()
                for name in sorted(files):
                    if backups[name] in current:
                        rename(current[backups[name]], name)
                if tag_sha() == SHA:
                    api(f"git/refs/tags/{TAG}", "PATCH", sha=OLD, force=True)
                api(f"releases/{RID}", "PATCH", body=original["body"])
            current = assets()
            for name in sorted(files):
                if incoming[name] in current:
                    remove(current[incoming[name]])
            raise
        # Only now are the previous assets redundant. The release ID and tag
        # name stay the same, and every canonical asset has been verified.
        for name in sorted(files):
            remove(final[backups[name]])
        assert set(assets()) == NAMES
        print(f"Updated existing preview {RID} at {SHA}; all {len(files)} assets verified.")

if __name__ == "__main__":
    main()
