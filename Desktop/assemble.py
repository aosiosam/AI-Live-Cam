from pathlib import Path
import base64,zlib,hashlib,sys
def restore(name,path,expected):
 data=zlib.decompress(base64.b64decode(''.join(f.read_text() for f in sorted(Path('Desktop').glob(name+'*.b64')))))
 assert hashlib.sha256(data).hexdigest()==expected
 Path(path).write_bytes(data)
if sys.argv[1]=='mac':
 restore('mac','MacCamera/app.asar','fe13adf8af91c6f1e6900dcf53e5f613f2e28908b49a88326657cf450a68085c')
 restore('icon','MacCamera/app.icns','9093e62e69be9738d95242af1eba027ad1addbfec278053fdd047605a89a6f4a')
 p=Path('MacCamera/build.py')
 p.write_text(p.read_text().replace('1218','1222').replace('1.2.18','1.2.22'))
else:
 restore('win','Desktop/client.asar','af9a21bbd8dcba5c2f938c9366146cb68eb7547ed3389379477f2cecab6cc680')
