"""Run on a Mac with Xcode 16+ selected. No provisioning or device installation."""
from pathlib import Path
from tempfile import TemporaryDirectory
import platform,subprocess
base=Path(__file__).resolve().parents[1]
if platform.system()!='Darwin':
    raise SystemExit('Requires macOS and Xcode')
def run(*argv):
    subprocess.run(argv,cwd=base,check=True)
with TemporaryDirectory(prefix='TubeLens-') as tmp:
    exe=str(Path(tmp)/'stream-test')
    arch=platform.machine()
    run('xcrun','swiftc','-target',arch+'-apple-macosx14.0','-parse-as-library','Shared/Vault.swift',
        'Engine/TranslationStream.swift','Engine/ChatEngine.swift','Tests/StreamCheck.swift','-o',exe)
    run(exe)
    for suffix,dest in [('macOS','platform=macOS'),('iOS','generic/platform=iOS Simulator')]:
        run('xcodebuild','-project','TubeLens.xcodeproj','-scheme','TubeLens-'+suffix,
            '-destination',dest,'-derivedDataPath',str(Path(tmp)/suffix),'-configuration','Debug',
            'CODE_SIGNING_ALLOWED=NO','CODE_SIGNING_REQUIRED=NO','build')
