#!/bin/sh
set -eu
umask 077
PATH=/usr/bin:/bin:/usr/sbin:/sbin; export PATH
[ "$#" -eq 4 ] || { echo 'Usage: build-signed-app.sh TEAM_ID SIGNING_IDENTITY PROVISIONING_PROFILE REVIEWED_SHA256' >&2; exit 2; }
team_id=$1
case "$team_id" in *[!A-Z0-9]*|'') echo 'Invalid team ID' >&2; exit 2;; esac
[ "${#team_id}" -eq 10 ] || { echo 'Team ID must have 10 characters' >&2; exit 2; }
# Resolve inputs before changing directory. Output and all build intermediates stay outside the checkout.
profile_dir=$(CDPATH= cd -- "$(dirname -- "$3")" && pwd -P)
profile="$profile_dir/$(basename -- "$3")"
[ -f "$profile" ] || { echo 'Profile unavailable' >&2; exit 2; }
source_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd -P)
out=$(mktemp -d /private/tmp/credential-actions.XXXXXXXX)
keep=0
cleanup() {
    if [ "$keep" -eq 1 ]; then
        rm -rf "$out/scratch" "$out/source" "$out/profile.plist" "$out/entitlements.plist"
    else
        rm -rf "$out"
    fi
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
app="$out/Credential Actions.app"
mkdir -p "$app/Contents/MacOS" "$out/scratch"
# Hash the copied bytes, not a pre-copy view of the checkout.
/usr/bin/python3 -I - "$source_dir" "$out/source" "$4" <<'PYSOURCE'
import hashlib, pathlib, re, sys
source, target, expected = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), sys.argv[3]
paths = ["Package.swift", "Sources/Policy/Policy.swift", "Sources/Helper/main.swift", "Sources/Helper/VariableActions.swift", "Tests/PolicyTests/PolicyTests.swift"]
if not re.fullmatch(r"[0-9a-f]{64}", expected):
    sys.exit("Invalid reviewed source digest")
h = hashlib.sha256()
for name in paths:
    data = (source / name).read_bytes()
    path = name.encode("utf-8")
    h.update(len(path).to_bytes(8, "big")); h.update(path)
    h.update(len(data).to_bytes(8, "big")); h.update(data)
    dest = target / name
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)
if h.hexdigest() != expected:
    sys.exit("Reviewed source digest mismatch")
PYSOURCE
cp "$profile" "$app/Contents/embedded.provisionprofile"
/usr/bin/env -i PATH=/usr/bin:/bin:/usr/sbin:/sbin HOME="$out" /usr/bin/security cms -D -i "$app/Contents/embedded.provisionprofile" -o "$out/profile.plist"
/usr/bin/python3 -I - "$out/profile.plist" "$team_id" <<'PYPROFILE'
import datetime, plistlib, sys
try:
    with open(sys.argv[1], 'rb') as f:
        p = plistlib.load(f)
    team = sys.argv[2]
    e = p.get('Entitlements', {})
    group = team + '.org.credentialactions.helper'
    groups = e.get('keychain-access-groups', [])
    expiry = p.get('ExpirationDate')
    valid = (p.get('TeamIdentifier') == [team]
             and e.get('com.apple.application-identifier') == group
             and isinstance(groups, list) and (group in groups or team + '.*' in groups)
             and not e.get('get-task-allow', False)
             and not e.get('com.apple.security.get-task-allow', False)
             and isinstance(expiry, datetime.datetime)
             and expiry > datetime.datetime.utcnow())
    if not valid:
        raise ValueError('profile does not authorize this app')
except (OSError, ValueError, TypeError, plistlib.InvalidFileException):
    sys.exit('Invalid or unauthorized provisioning profile')
PYPROFILE
cat > "$out/entitlements.plist" <<ENTITLEMENTS
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>com.apple.application-identifier</key><string>$team_id.org.credentialactions.helper</string><key>keychain-access-groups</key><array><string>$team_id.org.credentialactions.helper</string></array></dict></plist>
ENTITLEMENTS
/usr/bin/env -i PATH=/usr/bin:/bin:/usr/sbin:/sbin HOME="$out" TMPDIR="$out/scratch" /usr/bin/xcrun swift build --package-path "$out/source" --scratch-path "$out/scratch" -c release
cp "$out/scratch/release/credential-actions" "$app/Contents/MacOS/credential-actions"
cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>CFBundleExecutable</key><string>credential-actions</string><key>CFBundleIdentifier</key><string>org.credentialactions.helper</string><key>CredentialActionsTeamID</key><string>$team_id</string><key>CFBundleName</key><string>Credential Actions</string><key>CFBundlePackageType</key><string>APPL</string></dict></plist>
PLIST
/usr/bin/env -i PATH=/usr/bin:/bin:/usr/sbin:/sbin HOME="$out" /usr/bin/codesign --force --entitlements "$out/entitlements.plist" --options runtime --identifier org.credentialactions.helper --sign "$2" "$app"
/usr/bin/env -i PATH=/usr/bin:/bin:/usr/sbin:/sbin HOME="$out" /usr/bin/codesign --verify --strict -R "=anchor apple generic and identifier \"org.credentialactions.helper\" and certificate leaf[subject.OU] = \"$team_id\"" "$app"
keep=1
printf 'Built %s\n' "$app"
