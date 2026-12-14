"""Build from the supplied protected Electron application on a macOS runner."""
import hashlib
import os
import pathlib
import plistlib
import shutil
import struct
import subprocess
import sys
import tempfile

Path = pathlib.Path
root = Path(__file__).resolve().parent
os.chdir(root)
arch = sys.argv[1]
hashes = {
    "arm64": "00d345b061064de7e6e2c02bec7ffa1adb7ef488fe4b673bd8ad3e059a182245",
    "x64": "9ce4b0e25ce95e743b2d8f04ebfbfd76027060ff8b47829de22334fbdbdd4cc4"
}
target = {"arm64": "arm64", "x64": "x86_64"}[arch] + "-apple-macos13.0"
team = os.getenv("TEAM_ID", "XXXXXXXXXX")
identity = os.getenv("SIGN_IDENTITY")
bundle_id = "com.ai-live-cam.studio"
camera_id = bundle_id + ".camera"
group = team + ".livecam"
version = os.getenv("BUILD_NUMBER", "1226")

def run(*args):
    subprocess.run(args, check=True)

def plist(path, values):
    path.write_bytes(plistlib.dumps(values))

def sign(path, entitlements=None):
    args = ["codesign", "--force", "--sign", identity or "-"]
    if identity:
        args += ["--options", "runtime", "--timestamp"]
    if entitlements:
        file = staging / "rights.plist"
        plist(file, entitlements)
        args += ["--entitlements", file]
    run(*args, path)

with tempfile.TemporaryDirectory() as tmp:
    staging = Path(tmp)
    archive = staging / "electron.zip"
    url = "https://github.com/electron/electron/releases/download/v45.5.0/electron-v45.5.0-darwin-" + arch + ".zip"
    run("curl", "-fsSL", "--retry", "3", url, "-o", archive)
    if hashlib.sha256(archive.read_bytes()).hexdigest() != hashes[arch]:
        raise ValueError("Electron checksum mismatch")
    run("ditto", "-x", "-k", archive, staging)
    app = staging / "AI-live-Cam.app"
    (staging / "Electron.app").rename(app)
    contents = app / "Contents"
    extension = contents / "Library/SystemExtensions" / (camera_id + ".systemextension")
    ext = extension / "Contents"
    (ext / "MacOS").mkdir(parents=True)
    run("xcrun", "swiftc", "-swift-version", "5", "-target", target, "-O", "main.swift",
        "-o", ext / "MacOS/CameraExtension")
    run("xcrun", "clang", "-target", target, "-fobjc-arc", "-O2", "Host.m",
        "-framework", "Foundation", "-framework", "SystemExtensions", "-framework", "CoreMediaIO",
        "-framework", "CoreVideo", "-framework", "CoreMedia", "-o", contents / "MacOS/CameraHost")
    info = contents / "Info.plist"
    props = plistlib.loads(info.read_bytes())
    resources = contents / "Resources"
    (resources / "default_app.asar").unlink()
    shutil.copy("app.icns", resources / "electron.icns")
    shutil.copy("app.asar", resources / "app.asar")
    for license_name in ["LICENSE", "LICENSES.chromium.html"]:
        shutil.copy(staging / license_name, resources / license_name)
    data = Path("app.asar").read_bytes()
    length = struct.unpack_from("<I", data, 12)[0]
    digest = hashlib.sha256(data[16:16+length]).hexdigest()
    common = dict(CFBundleVersion=version, CFBundleShortVersionString="1.2.26", LSMinimumSystemVersion="13.0")
    props.update(common)
    props.update(CFBundleName="AI-live-Cam", CFBundleDisplayName="AI-live-Cam",
        CFBundleIdentifier=bundle_id, CFBundleExecutable="CameraHost",
        NSCameraUsageDescription="使用摄像头预览并生成实时画面。",
        NSSystemExtensionUsageDescription="安装 AI-live-Cam 虚拟摄像头供其他软件选择。",
        ElectronAsarIntegrity={"Resources/app.asar": {"algorithm":"SHA256", "hash":digest}})
    plist(info, props)
    plist(ext / "Info.plist", dict(common, CFBundlePackageType="SYSX", CFBundleIdentifier=camera_id,
        CFBundleExecutable="CameraExtension", CFBundleName="AI-live-Cam Camera",
        CFBundleInfoDictionaryVersion="6.0", NSSystemExtensionUsageDescription="将处理后的画面输出到虚拟摄像头。",
        CMIOExtension={"CMIOExtensionMachServiceName": group + ".camera"}))
    if identity:
        if team == "XXXXXXXXXX":
            raise ValueError("Missing TEAM_ID")
        for folder, profile in [(contents,"APP_PROFILE"), (ext,"CAMERA_PROFILE")]:
            shutil.copy(os.environ[profile], folder / "embedded.provisionprofile")
    rights = {"com.apple.security.application-groups":[group]}
    localized_usage={
      'en':('Allow camera access for preview and live video.','Install the virtual camera for other apps.'),
      'zh-Hans':('使用摄像头预览并生成实时画面。','安装虚拟摄像头供其他软件选择。'),
      'zh-Hant':('使用攝影機預覽並產生即時畫面。','安裝虛擬攝影機供其他軟體選擇。'),
      'ja':('カメラをプレビューと配信に使用します。','他のアプリ用の仮想カメラを追加します。')}
    for lang,(camera,plugin) in localized_usage.items():
        for folder in [resources,ext/'Resources']:
            directory=folder/(lang+'.lproj')
            directory.mkdir(parents=True,exist_ok=True)
            (directory/'InfoPlist.strings').write_text(f'"NSCameraUsageDescription" = "{camera}";\\n"NSSystemExtensionUsageDescription" = "{plugin}";'.replace('\\n',chr(10)),encoding='utf-16')
    sign(extension, {**rights, "com.apple.security.app-sandbox":True,
        "com.apple.security.device.camera":True})
    jit = {"com.apple.security.cs.allow-jit":True}
    frameworks = contents / "Frameworks"
    for item in frameworks.rglob("*"):
        if item.is_symlink() or not item.is_file():
            continue
        if item.suffix == ".dylib" or item.name in ("chrome_crashpad_handler", "ShipIt","app_shim_loader"):
            sign(item)
    for suffix in ["*.xpc","*.app","*.framework"]:
        for item in sorted(frameworks.rglob(suffix),key=lambda x: -len(x.parts)):
            if not item.is_symlink():
                sign(item, jit if suffix=="*.app" else None)
    sign(contents / "MacOS/Electron", jit)
    sign(app, {**rights, **jit, "com.apple.developer.system-extension.install":True})
    run("codesign", "--verify", "--deep", "--strict", app)
    dest = root / ("AI-live-Cam-" + arch + "-build-check.zip")
    run("ditto", "-c", "-k", "--keepParent", app, dest)
    if identity and os.getenv("NOTARY_PROFILE"):
        run("xcrun","notarytool","submit",dest,"--keychain-profile",os.environ["NOTARY_PROFILE"],"--wait")
        run("xcrun","stapler","staple",app)
        run("spctl","--assess","--type","execute",app)
        run("ditto","-c","-k","--keepParent",app,root / ("AI-live-Cam-mac-"+arch+".zip"))

