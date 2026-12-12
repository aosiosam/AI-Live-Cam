"""Build the portable test client from the project's previous clean release.
Run on Windows with Python 3, pefile, and PyInstaller's Windows version-resource tools.
An optional argument selects a new output directory.
"""
import hashlib
import json
import shutil
import struct
import sys
import tempfile
from pathlib import Path

import pefile
from PyInstaller.utils.win32 import versioninfo


HERE = Path(__file__).resolve().parent
PREVIOUS = '1.2.17'
VERSION = '1.2.22'
BASE = HERE / 'base'
SOURCE = HERE / '充值对接'
LAUNCHER = 'AI 换人换装.exe'
ASAR_DIGEST = '2b3e53f0f66d06c96a6eaa7496f030eceeec397ab4593cbc7e548aa80aec9ac6'
SOURCES = ('customer-auth.cjs', 'main.cjs', 'preload.cjs', 'ui/index.html',
           'ui/app.js', 'ui/studio.css', 'ui/recharge.js', 'ui/payment-qr.js','ui/invite-qr.js','ui/login.html','ui/register.html','login-window.cjs','ui/app-icon.ico','ui/ai-live-cam-logo.png')


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def hashes(raw, block_size):
    blocks = [digest(raw[start:start + block_size]) for start in range(0, len(raw), block_size)]
    return digest(raw), blocks or [digest(b'')]


def unpack(bundle):
    _, packed, _, header_size = struct.unpack_from('<4I', bundle)
    header = bundle[16:16 + header_size]
    tree = json.loads(header)
    files = {}
    contents = {}

    def visit(nodes, prefix):
        for entry_name, entry in nodes.items():
            name = prefix + entry_name
            if 'files' in entry:
                visit(entry['files'], name + '/')
                continue
            offset = 8 + packed + int(entry['offset'])
            raw = bundle[offset:offset + entry['size']]
            meta = entry['integrity']
            if meta['algorithm'] != 'SHA256' or hashes(raw, meta['blockSize']) != (meta['hash'], meta['blocks']):
                raise ValueError('Invalid baseline archive entry: ' + name)
            files[name] = entry
            contents[name] = raw

    visit(tree['files'], '')
    return tree, files, contents, digest(header)


def apply_sources(contents):
    for name in SOURCES:
        contents[name] = (SOURCE / name).read_bytes()
    old = ('"version": "' + PREVIOUS + '"').encode()
    if contents['package.json'].count(old) != 1:
        raise ValueError('Unexpected package version')
    contents['package.json'] = contents['package.json'].replace(old, ('"version": "' + VERSION + '"').encode())


def repack(tree, files, contents):
    order = sorted(files, key=lambda name: int(files[name]['offset']))
    added = sorted(set(contents) - set(files))
    for name in added:
        nodes = tree['files']
        pieces = name.split('/')
        for piece in pieces[:-1]:
            nodes = nodes.setdefault(piece, {'files': {}})['files']
        entry = {'integrity': {'algorithm': 'SHA256', 'blockSize': 4194304}}
        nodes[pieces[-1]] = files[name] = entry
    offset = 0
    bodies = []
    for name in order + added:
        raw, entry = contents[name], files[name]
        meta = entry['integrity']
        meta['hash'], meta['blocks'] = hashes(raw, meta['blockSize'])
        entry['size'], entry['offset'] = len(raw), str(offset)
        offset += len(raw)
        bodies.append(raw)
    header = json.dumps(tree, ensure_ascii=False, separators=(',', ':')).encode()
    padding = (-len(header)) % 4
    fields = struct.pack('<4I', 4, 8+len(header)+padding, 4+len(header)+padding, len(header))
    return fields + header + bytes(padding) + b''.join(bodies), digest(header)


def update_resource(file, kind, name, update):
    pe = pefile.PE(str(file), fast_load=True)
    try:
        pe.parse_data_directories(directories=[2])
        items = pe.DIRECTORY_ENTRY_RESOURCE.entries
        for key in (kind, name):
            found = next(ent for ent in items if (str(ent.name) if ent.name else ent.id) == key)
            items = found.directory.entries
        data = items[0].data.struct
        offset, length = pe.get_offset_from_rva(data.OffsetToData), data.Size
    finally:
        pe.close()
    with file.open('r+b') as handle:
        handle.seek(offset)
        old = handle.read(length)
        new = update(old)
        if len(new) != length:
            raise ValueError('Unexpected PE resource size')
        handle.seek(offset)
        handle.write(new)


def update_launcher_version(path):
    info = versioninfo.read_version_info_from_executable(str(path))
    fields = {'FileVersion', 'ProductVersion', 'Assembly Version'}
    updated = set()
    for group in info.kids:
        if group.name == 'StringFileInfo':
            for table in group.kids:
                for entry in table.kids:
                    if entry.name in fields:
                        if entry.val != PREVIOUS + '.0':
                            raise ValueError('Unexpected launcher ' + entry.name)
                        entry.val = VERSION + '.0'
                        updated.add(entry.name)
    if updated != fields:
        raise ValueError('Missing launcher version metadata')
    major, minor, patch = map(int, VERSION.split('.'))
    info.ffi.fileVersionMS = info.ffi.productVersionMS = (major << 16) | minor
    info.ffi.fileVersionLS = info.ffi.productVersionLS = patch << 16
    versioninfo.write_version_info_to_executable(str(path), info)


def build(output):
    if output.exists():
        raise FileExistsError(output)
    baseline = (BASE / 'Studio/resources/app.asar').read_bytes()
    if digest(baseline) != ASAR_DIGEST:
        raise ValueError('Expected the original ' + PREVIOUS + ' test archive')
    tree, files, contents, old_header = unpack(baseline)
    bundle = Path('client.asar').read_bytes()
    _,_,new,new_header = unpack(bundle)
    Path('app-icon.ico').write_bytes(new['ui/app-icon.ico'])
    def integrity_record(old):
        if b'app.asar' not in old or old.count(old_header.encode()) != 1:
            raise ValueError('Unexpected Electron integrity manifest')
        return old.replace(old_header.encode(), new_header.encode())

    # Stage in the destination filesystem so an interrupted build cannot publish half a client.
    with tempfile.TemporaryDirectory(prefix='client-' + VERSION + '-', dir=output.parent) as build_root:
        staged = Path(build_root) / 'release'
        shutil.copytree(BASE / 'Studio', staged / 'Studio')
        shutil.copy2(BASE / LAUNCHER, staged / LAUNCHER)
        (staged / 'Studio/resources/app.asar').write_bytes(bundle)
        update_resource(staged / 'Studio/XmaxStudio.exe', 'INTEGRITY', 'ELECTRONASAR', integrity_record)
        launcher = staged / LAUNCHER
        update_launcher_version(launcher)
        staged.rename(output)
    print(output / LAUNCHER)


from pathlib import Path
import struct,base64
from PIL import Image
from PyInstaller.compat import win32api as api
import pefile
def resources(path):
 pe=pefile.PE(str(path),fast_load=True)
 pe.parse_data_directories(directories=[2])
 data={}
 for r in pe.DIRECTORY_ENTRY_RESOURCE.entries:
  for i in r.directory.entries:
   for lang in i.directory.entries:
    res=lang.data.struct
    data[(r.id or str(r.name),i.id or str(i.name),lang.id)]=pe.get_data(res.OffsetToData,res.Size)
 pe.close()
 return data
def update(path):
 ico=Path('app-icon.ico').read_bytes()
 count=struct.unpack_from('<H',ico,4)[0]
 assert count==len(sizes)
 old=resources(path)
 groupkey=next(k for k in old if k[0]==14)
 lang=groupkey[-1]
 items={}
 group=bytearray(ico[:6])
 first=min(k[1] for k in old if k[0]==3)
 for j in range(count):
  start=6+16*j
  length,pos=struct.unpack_from('<II',ico,start+8)
  group.extend(ico[start:start+12]+struct.pack('<H',first+j))
  items[3,first+j,lang]=ico[pos:pos+length]
 items[groupkey]=bytes(group)
 h=api.BeginUpdateResource(str(path.resolve()),False)
 try:
  for (typ,id,language),data in items.items():api.UpdateResource(h,typ,id,data,language)
 except Exception:
  api.EndUpdateResource(h,True)
  raise
 api.EndUpdateResource(h,False)
 current=resources(path)
 assert all(current[k]==v for k,v in items.items())
 assert all(current[k]==v for k,v in old.items() if k[0] not in [3,14])
 print(path.name, 'verified',count,'icons')

root=HERE/'client'
build(root)
update(root/LAUNCHER)
update(root/'Studio/XmaxStudio.exe')
