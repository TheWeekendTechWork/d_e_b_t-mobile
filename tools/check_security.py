"""Offline PR checks. Print only paths, never matched secrets."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
from defusedxml import ElementTree as ET


def require(condition, message):
    if not condition:
        sys.exit(message)


wrapper = Path("android/gradle/wrapper/gradle-wrapper.jar")
require(hashlib.sha256(wrapper.read_bytes()).hexdigest() ==
        "2db75c40782f5e8ba1fc278a5574bab070adccb2d21ca5a6e5ed840888448046",  # pragma: allowlist secret
        "Review Gradle wrapper against official checksum")
files = subprocess.check_output(["git", "ls-files", "-z"]).decode().split("\0")
for path in map(Path, files):
    require(path.suffix.lower() not in {".db", ".sqlite", ".sqlite3", ".keystore",
            ".jks", ".pem", ".key", ".apk", ".aab", ".token", ".p12"} and
            not path.name.startswith(".env"), f"Private or generated file: {path}")
scan = json.loads(subprocess.check_output(["detect-secrets", "scan"]))
require(not scan["results"], "Review potential secrets in " + ", ".join(scan["results"]))

main = Path("android/app/src/main")
android = "{http://schemas.android.com/apk/res/android}"
app = ET.parse(main / "AndroidManifest.xml").find("application")
for attr in ("allowBackup", "usesCleartextTraffic"):
    require(app.get(android + attr) == "false", f"Require {attr}=false")
exported = {node.get(android + "name") for node in app if node.get(android + "exported") == "true"}
require(exported == {".SetupProvider", ".UnlockActivity"}, "Review exported components")
provider = app.find("provider")
require(provider.get(android + "permission") == "android.permission.DUMP", "Protect setup provider")
config = ET.parse(main / "res/xml/network_security_config.xml")
require(config.find("base-config").get("cleartextTrafficPermitted") == "false", "Require TLS")
for domain in config.iter("domain"):
    require(domain.text in {"localhost", "127.0.0.1"} and domain.get("includeSubdomains") == "false",
            "Only loopback is allowed for USB")
