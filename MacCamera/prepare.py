"""Restore the public test client's assets, then apply the camera integration."""
import base64
import hashlib
import io
import json
from pathlib import Path
import struct
import subprocess
import zipfile
import zlib

archive = Path("base.zip")
if not archive.exists():
    subprocess.run(["curl", "-fLsS", "--retry", "3",
        "https://media.githubusercontent.com/media/aosiosam/AI-Live-Cam/541cd8885402c3de46020a620e32eedb28ec3b91/AI-live/AI-live-Cam-mac-arm64.zip",
        "-o", archive], check=True)
if hashlib.sha256(archive.read_bytes()).hexdigest() != "a8abb4b26c6df1ca2eff757bb99c6479977640bf064a807791be2a3af9e8ed50":
    raise ValueError("Unrecognized base client")
with zipfile.ZipFile(archive) as z:
    resources = "AI-live-Cam.app/Contents/Resources/"
    original = z.read(resources + "app.asar")
    Path("app.icns").write_bytes(z.read(resources + "electron.icns"))
_, n, _, header_size = struct.unpack_from("<4I", original)
tree = json.loads(original[16:16+header_size])
files = {}
def collect(directory, prefix):
    for name, entry in directory["files"].items():
        key = prefix + name
        if "files" in entry:
            collect(entry, key + "/")
        else:
            start = 8 + n + int(entry["offset"])
            files[key] = (entry, original[start:start + entry["size"]])
collect(tree, "")
patch = json.loads(zlib.decompress(base64.b64decode(Path("camera.b64").read_text())))
body = bytearray()
for key, (entry, data) in files.items():
    if key in patch:
        data = base64.b64decode(patch[key])
        integrity = entry["integrity"]
        integrity["hash"] = hashlib.sha256(data).hexdigest()
        block = integrity["blockSize"]
        integrity["blocks"] = [hashlib.sha256(data[i:i+block]).hexdigest() for i in range(0,len(data),block)]
    entry.update(offset=str(len(body)), size=len(data))
    body.extend(data)
header = json.dumps(tree, ensure_ascii=False, separators=(",",":")).encode()
size = (len(header)+3) & ~3
Path("app.asar").write_bytes(struct.pack("<4I",4,size+8,size+4,len(header))+header.ljust(size,b"\0")+body)


