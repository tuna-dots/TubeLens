"""Build private offline TubeLens PC installers from the generated desktop ZIP."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import gzip
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
import tarfile
from tempfile import TemporaryDirectory
import urllib.request
import zipfile


HERE = Path(__file__).resolve().parent
INSTALL = HERE / "TubeLens-PC" / "install"
NODE_VERSION = "v24.24.0"
NODE_RELEASE = f"https://nodejs.org/dist/{NODE_VERSION}/"
# SHA-256 values from the official release's published checksum statement.
# https://nodejs.org/en/blog/release/v24.24.0/#shasums
TARGETS = {
    "win-x64": ("zip", "97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc"),
    "win-arm64": ("zip", "e182bd1026a6811c5ef22d8380dcc0bbb78006f752ee911f830f9b418e0da22f"),
    "darwin-x64": ("tar.xz", "9f749d88dc6e897408052afabe47634f9543b3f79a1e019324cbc8adba4c4862"),
    "darwin-arm64": ("tar.xz", "b44dda7ea8b483f634fc68905757ce3f75f20a52467d748a12dfc364eb605960"),
    "linux-x64": ("tar.xz", "e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17"),
    "linux-arm64": ("tar.xz", "1d72b6c0f94bed300f455af7a57c373b1b899cf6768c51176b336a200db5de31"),
}


def sha256_file(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def source_files(package):
    files = {}
    seen = set()
    with zipfile.ZipFile(package) as archive:
        for entry in archive.infolist():
            if entry.is_dir():
                continue
            name = PurePosixPath(entry.filename)
            if (not name.parts or name.parts[0] != "TubeLens-PC" or len(name.parts) < 2
                    or any(part in ("..", ".") for part in name.parts)
                    or ":" in entry.filename or "\\" in entry.filename
                    or (entry.external_attr >> 16) & 0o170000 not in (0, 0o100000)):
                raise ValueError(f"Unexpected file in PC archive: {entry.filename}")
            relative = PurePosixPath(*name.parts[1:]).as_posix()
            if relative.lower() in seen or relative.split("/")[0] in ("install", "runtime"):
                raise ValueError(f"Duplicate or reserved file in PC archive: {relative}")
            seen.add(relative.lower())
            files[relative] = archive.read(entry)
    required = {
        "README.md", "LICENSE", "setup.mjs", "extension/manifest.json", "firefox/manifest.json",
        "native/host.mjs", "native/auth.mjs", "native/engine.mjs"
    }
    if required - files.keys():
        raise ValueError(f"Incomplete PC package: {sorted(required - files.keys())}")
    version = json.loads(files["extension/manifest.json"])["version_name"]
    if not re.fullmatch(r"[0-9][A-Za-z0-9.-]*[A-Za-z0-9]", version):
        raise ValueError("Unexpected TubeLens release version")
    return version, files


def runtime_from_release(target, cache, download):
    extension, expected = TARGETS[target]
    stem = f"node-{NODE_VERSION}-{target}"
    archive = cache / f"{stem}.{extension}"
    if not archive.exists() and download:
        with TemporaryDirectory(dir=cache) as temp:
            pending = Path(temp) / archive.name
            with urllib.request.urlopen(NODE_RELEASE + archive.name, timeout=60) as response:
                if response.geturl() != NODE_RELEASE + archive.name:
                    raise ValueError("Unexpected redirect for the official Node.js runtime")
                with pending.open("wb") as output:
                    while block := response.read(1 << 20):
                        output.write(block)
            if sha256_file(pending) != expected:
                raise ValueError(f"Node.js download does not match release checksums: {archive.name}")
            pending.replace(archive)
    if not archive.is_file():
        raise FileNotFoundError(f"Missing Node.js archive: {archive}. Add the official file to the cache or pass --download.")
    if sha256_file(archive) != expected:
        raise ValueError(f"Node.js archive does not match release checksums: {archive}")
    if extension == "zip":
        with zipfile.ZipFile(archive) as source:
            binary, license_bytes = (source.read(f"{stem}/{name}") for name in ("node.exe", "LICENSE"))
    else:
        with tarfile.open(archive, "r:xz") as source:
            parts = []
            for name in ("bin/node", "LICENSE"):
                member = source.getmember(f"{stem}/{name}")
                if not member.isfile():
                    raise ValueError(f"Missing regular file in verified Node.js archive: {name}")
                parts.append(source.extractfile(member).read())
            binary, license_bytes = parts
    if not binary or not license_bytes:
        raise ValueError(f"Runtime or license missing: {target}")
    os_name, arch = target.split("-")
    metadata = {
        "version": NODE_VERSION,
        "platform": "win32" if os_name == "win" else os_name,
        "arch": arch,
        "sha256": hashlib.sha256(binary).hexdigest(),
        "licenseSha256": hashlib.sha256(license_bytes).hexdigest(),
        "upstream": NODE_RELEASE + archive.name,
        "upstreamSha256": expected,
    }
    return {
        "runtime/node.exe" if os_name == "win" else "runtime/node": (binary, 0o755),
        "runtime/LICENSE": (license_bytes, 0o644),
        "runtime/runtime.json": (json.dumps(metadata, indent=2).encode() + b"\n", 0o644),
    }


def build_windows_launcher(working_directory, compiler):
    if compiler is None:
        windows = Path(r"C:\Windows\Microsoft.NET")
        compiler = next((path for flavor in ("Framework64", "Framework") if
                         (path := windows / flavor / "v4.0.30319" / "csc.exe").is_file()), None)
    if compiler is None:
        raise FileNotFoundError("To build the Windows GUI, provide the path to a .NET Framework C# compiler with --csc.")
    executable = working_directory / "Install TubeLens.exe"
    subprocess.run([
        str(compiler), "/nologo", "/codepage:65001", "/target:winexe", "/platform:anycpu",
        "/optimize+", "/reference:System.Windows.Forms.dll", "/reference:System.Drawing.dll",
        "/win32manifest:" + str(INSTALL / "SetupWindow.manifest"),
        "/win32icon:" + str(INSTALL / "TubeLens.ico"),
        "/out:" + str(executable), str(INSTALL / "SetupWindow.cs")
    ], check=True)
    host = working_directory / "TubeLensHost.exe"
    subprocess.run([
        str(compiler), "/nologo", "/codepage:65001", "/target:winexe", "/platform:anycpu",
        "/optimize+", "/win32icon:" + str(INSTALL / "TubeLens.ico"),
        "/out:" + str(host), str(INSTALL / "TubeLensHost.cs")
    ], check=True)
    return executable.read_bytes(), host.read_bytes()


def pack(target, output, version, common, cache, download, win_launcher):
    files = dict(common)
    files.update(runtime_from_release(target, cache, download))
    if target.startswith("win-"):
        setup, host = win_launcher
        files["Install TubeLens.exe"] = (setup, 0o755)
        files["runtime/TubeLensHost.exe"] = (host, 0o755)
        files["install/TubeLensHost.cs"] = ((INSTALL / "TubeLensHost.cs").read_bytes(), 0o644)
        runtime = json.loads(files["runtime/runtime.json"][0])
        runtime["hostSha256"] = hashlib.sha256(host).hexdigest()
        files["runtime/runtime.json"] = (json.dumps(runtime, indent=2).encode() + b"\n", 0o644)
        files["install/SetupWindow.cs"] = ((INSTALL / "SetupWindow.cs").read_bytes(), 0o644)
        files["install/SetupWindow.manifest"] = ((INSTALL / "SetupWindow.manifest").read_bytes(), 0o644)
        extension = "zip"
    else:
        suffix = "command" if target.startswith("darwin-") else "sh"
        name = f"Install TubeLens.{suffix}"
        files[name] = ((INSTALL / name).read_bytes().replace(b"\r\n", b"\n"), 0o755)
        extension = "zip" if suffix == "command" else "tar.gz"
    root = f"TubeLens-PC-Setup-{version}-{target}"
    name = f"{root}.{extension}"
    with TemporaryDirectory(dir=output) as temporary:
        pending = Path(temporary) / name
        if extension == "zip":
            with zipfile.ZipFile(pending, "w", compression=zipfile.ZIP_DEFLATED) as archive:
                for relative, (content, mode) in sorted(files.items()):
                    entry = zipfile.ZipInfo(f"{root}/{relative}", (2026, 12, 13, 0, 0, 0))
                    entry.create_system = 3
                    entry.external_attr = (0o100000 | mode) << 16
                    archive.writestr(entry, content, compress_type=zipfile.ZIP_DEFLATED)
            with zipfile.ZipFile(pending) as archive:
                for relative, (content, mode) in files.items():
                    entry = archive.getinfo(f"{root}/{relative}")
                    if (entry.external_attr >> 16) & 0o777 != mode or archive.read(entry) != content:
                        raise ValueError(f"Installer verification failed: {name}/{relative}")
        else:
            with pending.open("wb") as stream, gzip.GzipFile(filename="", fileobj=stream, mode="wb", mtime=0) as compressed:
                with tarfile.open(fileobj=compressed, mode="w|") as archive:
                    for relative, (content, mode) in sorted(files.items()):
                        entry = tarfile.TarInfo(f"{root}/{relative}")
                        entry.mode = mode
                        entry.size = len(content)
                        archive.addfile(entry, io.BytesIO(content))
            with tarfile.open(pending, "r|gz") as archive:
                remaining = dict(files)
                for entry in archive:
                    prefix, _, relative = entry.name.partition("/")
                    content, mode = remaining.pop(relative)
                    if prefix != root or not entry.isfile() or entry.mode != mode or archive.extractfile(entry).read() != content:
                        raise ValueError(f"Installer verification failed: {name}/{relative}")
                if remaining:
                    raise ValueError(f"Missing files in {name}")
        destination = output / name
        pending.replace(destination)
    print(f"{destination.name} verified ({destination.stat().st_size:,} bytes)", flush=True)


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("package", type=Path, help="generated TubeLens-PC-<version>.zip")
    args.add_argument("output", type=Path, help="directory for installation archives")
    args.add_argument("--cache", type=Path, default=HERE / ".installer-runtime-cache")
    args.add_argument("--download", action="store_true", help="allow downloading missing fixed-version files from nodejs.org")
    args.add_argument("--platform", choices=TARGETS, action="append", help="repeat to limit platforms (default: all)")
    args.add_argument("--csc", type=Path, help="optional path to the Windows .NET Framework C# compiler")
    options = args.parse_args()
    platforms = options.platform or tuple(TARGETS)
    output = options.output.resolve()
    cache = options.cache.resolve()
    output.mkdir(parents=True, exist_ok=True)
    if options.download:
        cache.mkdir(parents=True, exist_ok=True)
    version, sources = source_files(options.package)
    common = {name: (data, 0o644) for name, data in sources.items()}
    common["install/installer.mjs"] = ((INSTALL / "installer.mjs").read_bytes(), 0o644)
    with TemporaryDirectory(dir=output) as temporary:
        launcher = build_windows_launcher(Path(temporary), options.csc) if any(p.startswith("win-") for p in platforms) else None
    with ThreadPoolExecutor(max_workers=3) as workers:
        jobs = [
            workers.submit(pack, target, output, version, common, cache, options.download, launcher)
            for target in dict.fromkeys(platforms)
        ]
        for job in jobs:
            job.result()
    archives = sorted(path for path in output.glob(f"TubeLens-PC-Setup-{version}-*")
                      if path.name.endswith((".zip", ".tar.gz")))
    (output / "SHA256SUMS.txt").write_text(
        "".join(f"{sha256_file(path)}  {path.name}\n" for path in archives), encoding="ascii")


if __name__ == "__main__":
    main()
