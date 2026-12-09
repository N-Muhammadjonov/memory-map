"""Publish the immutable, successful V54 QA build as a clearly labelled preview."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import zipfile

REPO = "N-Muhammadjonov/memory-map"
RUN = 48245944877
REVISION = "48cc61e85b905b35d78e256828e5748155a181c2"
TAG = "v54-preview"
TITLE = "Memory Map V54 - Preview"
# IDs, archive digests and filenames are pinned to CI #8, not to a moving branch.
ARTIFACTS = {
    "MemoryMap-macos-arm64": (16257786253, "84f90b3b3567d9542a85be5284a07b4f5bf53726e60e4dcfb0e82b481674b2d4", ["MemoryMap-macos-arm64.dmg", "MemoryMap-macos-arm64.bin"]),
    "MemoryMap-macos-x64": (16258415799, "b7f758edb87472114dcdee2c588a4ea8a31057ec8592495c9e2823f515e36b3f", ["MemoryMap-macos-x64.dmg", "MemoryMap-macos-x64.bin"]),
    "MemoryMap-windows-x64": (16255529974, "eca2c851338021489ec37e770794c7e91c9ab2b5d037897167ca81af867142d3", ["MemoryMap-windows-x64.exe"]),
    "MemoryMap-linux-x64": (16256473870, "1fb56065d59b9f730d4251a149b4146ebb30ad0a547660390fb2536148a34078", ["MemoryMap-linux-x64.tar.gz", "MemoryMap-linux-x64.bin"]),
    "MemoryMap-linux-arm64": (16256551744, "2e10711dfabb2c84ff3720cc70682e1163d53009d585fb7e0fe0652a84a89e4e", ["MemoryMap-linux-arm64.tar.gz", "MemoryMap-linux-arm64.bin"]),
    "MemoryMap-android-QA": (16256821535, "b86dc2edba0a5ed63eb9a74e63d791eb5de3d0e08c8a269ff4c62f7fd802aab2", ["MemoryMap-android-QA.apk"]),
}
EXPECTED_JOBS = {
    "runtime-integrity", "native-build / android",
    "native-build / build (ubuntu-24.04-arm, MemoryMap-linux-arm64, dist/MemoryMap)",
    "native-build / build (ubuntu-22.04, MemoryMap-linux-x64, dist/MemoryMap)",
    "native-build / build (windows-2022, MemoryMap-windows-x64, dist/MemoryMap.exe)",
    "native-build / build (macos-15-intel, MemoryMap-macos-x64, dist/MemoryMap)",
    "native-build / build (macos-15, MemoryMap-macos-arm64, dist/MemoryMap)",
}


def command(*args):
    subprocess.run(args, check=True)


def api(path):
    return json.loads(subprocess.check_output(["gh", "api", path], text=True))


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def main():
    assert os.environ["GITHUB_REPOSITORY"] == REPO
    base = f"repos/{REPO}"
    run = api(f"{base}/actions/runs/{RUN}")
    assert (run["head_sha"], run["status"], run["conclusion"], run["head_branch"]) == (
        REVISION, "completed", "success", "qa/v54-recovered-runtime")
    jobs = api(f"{base}/actions/runs/{RUN}/jobs?per_page=100")["jobs"]
    assert len(jobs) == len(EXPECTED_JOBS)
    assert {job["name"] for job in jobs} == EXPECTED_JOBS
    assert all(job["status"] == "completed" and job["conclusion"] == "success" for job in jobs)
    rows = api(f"{base}/actions/runs/{RUN}/artifacts?per_page=100")["artifacts"]
    actual = {row["name"]: row for row in rows}
    assert set(actual) == set(ARTIFACTS) and len(rows) == len(ARTIFACTS)
    existing = [release for release in api(f"{base}/releases?per_page=100") if release["tag_name"] == TAG]
    assert not existing, "Preview release already exists; do not overwrite assets."
    with tempfile.TemporaryDirectory(prefix="memory-map-preview-") as tmp:
        root = Path(tmp)
        out = root / "out"
        out.mkdir()
        for name, (artifact_id, digest, files) in ARTIFACTS.items():
            row = actual[name]
            assert row["id"] == artifact_id and not row["expired"]
            assert row["digest"] == "sha256:" + digest
            assert row["workflow_run"]["head_sha"] == REVISION
            archive = root / (name + ".zip")
            command("curl", "--fail", "--silent", "--show-error", "--location", "--retry", "3",
                    "--header", "Authorization: Bearer " + os.environ["GH_TOKEN"],
                    "--header", "Accept: application/vnd.github+json",
                    "--output", str(archive),
                    f"https://api.github.com/{base}/actions/artifacts/{artifact_id}/zip")
            assert archive.stat().st_size == row["size_in_bytes"], name
            assert sha256(archive) == digest, name
            with zipfile.ZipFile(archive) as zipped:
                assert zipped.testzip() is None, name
                assert len(zipped.namelist()) == len(files)
                assert set(zipped.namelist()) == set(files), zipped.namelist()
                for filename in files:
                    assert Path(filename).name == filename and not (out / filename).exists()
                    zipped.extract(filename, out)
                    assert (out / filename).stat().st_size > 0
            archive.unlink()
            print(f"PASS {name}: archive digest, CRC and exact assets", flush=True)
        assets = sorted(out.iterdir())
        assert len(assets) == 10
        checksums = out / "SHA256SUMS.txt"
        checksums.write_text("".join(f"{sha256(asset)}  {asset.name}\n" for asset in assets), encoding="utf-8")
        notes = root / "notes.md"
        notes.write_text(
            "## Memory Map V54 Preview\n\n"
            "Verified installation packages from [CI #8](https://github.com/N-Muhammadjonov/memory-map/actions/runs/48245944877). "
            "All six platform jobs and runtime integrity checks passed; 141 Python tests, 81 JavaScript tests, and six browser regression suites passed on Linux x64.\n\n"
            "### Downloads\n"
            "- macOS Apple Silicon: MemoryMap-macos-arm64.dmg\n"
            "- macOS Intel: MemoryMap-macos-x64.dmg\n"
            "- Windows x64: MemoryMap-windows-x64.exe\n"
            "- Linux x64: MemoryMap-linux-x64.tar.gz\n"
            "- Linux ARM64: MemoryMap-linux-arm64.tar.gz\n"
            "- Android: MemoryMap-android-QA.apk (debug-signed test package, not a production update)\n\n"
            "Check file integrity with SHA256SUMS.txt. The macOS packages are not Developer ID notarized. "
            "This preview uses the recovered V54 runtime; full editable document-module source recovery and final release checks remain open. "
            "Do not use the preview as a production upgrade; back up your encrypted vault before testing. "
            "This is not the stable or latest release.\n\n"
            f"Verified revision: `{REVISION}`.\n", encoding="utf-8")
        all_assets = assets + [checksums]
        command("gh", "release", "create", TAG, "--repo", REPO, "--target", REVISION,
                "--title", TITLE, "--notes-file", str(notes), "--draft", "--prerelease", "--latest=false")
        command("gh", "release", "upload", TAG, "--repo", REPO, *map(str, all_assets))
        drafts = [release for release in api(f"{base}/releases?per_page=100") if release["tag_name"] == TAG]
        assert len(drafts) == 1
        draft = drafts[0]
        assert draft["draft"] and draft["prerelease"] and draft["target_commitish"] == REVISION
        attached = {asset["name"]: asset for asset in draft["assets"]}
        assert set(attached) == {path.name for path in all_assets}
        for path in all_assets:
            asset = attached[path.name]
            assert asset["state"] == "uploaded" and asset["size"] == path.stat().st_size
            assert asset.get("digest") == "sha256:" + sha256(path), path.name
        command("gh", "release", "edit", TAG, "--repo", REPO, "--draft=false", "--prerelease", "--latest=false")
        release = api(f"{base}/releases/tags/{TAG}")
        assert not release["draft"] and release["prerelease"]
        assert len(release["assets"]) == len(all_assets)
        tag = api(f"{base}/git/ref/tags/{TAG}")
        assert tag["object"]["type"] == "commit" and tag["object"]["sha"] == REVISION
        print("PASS: publicly visible preview:", release["html_url"], flush=True)


if __name__ == "__main__":
    main()
