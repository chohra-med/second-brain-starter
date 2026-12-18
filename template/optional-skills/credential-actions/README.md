# Credential actions: security-review prototype

**Do not install or activate the signed helper or use real secrets yet.** Mirroring these source files is permitted. Signed identity, data-protection Keychain, native owner authentication and live behavior require independent review and owner-run acceptance. An unsigned or unprovisioned build refuses secret operations; the fixed browser-opening action remains available. Nothing is installed by the build.

The PayPal action opens the fixed `https://www.sandbox.paypal.com/signin` address in the system browser. The owner signs in there using their browser or password manager and handles MFA. The helper does not store the PayPal password or read pages, DOM, cookies, or tokens. A successful system-browser launch returns `browser-opened`; this does not establish authentication. Unknown or extra arguments return `unavailable`. PayPal directs integrations to use a system browser or approved mechanism: https://developer.paypal.com/api/rest/reference/info-security-guidelines/.

The separate `check-variable ALIAS` operation checks a bearer token against one owner-declared exact HTTPS read-only staging endpoint enrolled in the native owner UI. It returns only `ok`, `unauthorized`, or `unavailable`. No token or endpoint is accepted from CLI. Reads forbid interactive authentication; the owner must confirm the endpoint is a read-only staging status endpoint. The owner authenticates with macOS before changing records. Records use the data-protection Keychain, a team-and-app-specific signed access group, non-synchronizing device-only accessibility, and atomic update/add operations. The owner authenticates once before each mutation. This has not been validated against a provisioned signed app. Do not enroll real data until reviewed.

`swift test` runs offline policy tests. The owner may inspect `scripts/build-signed-app.sh`; it accepts a public ten-character team identifier certificate signing identity, exact-app provisioning profile, and independently reviewed source SHA-256 and creates a release-signed application in a fresh owner-private directory under /private/tmp, outside the checkout. It does not install the app. The profile must authorize the exact application identifier and access group (including a team wildcard group); it is embedded in the bundle. The signed bundle metadata pins the team identifier, and a missing identifier fails closed for secret operations. The final application requires hardened runtime, an Apple-issued identity matching the pinned team and identifier, and rejects debugging or dangerous code-signing entitlements and DYLD overrides. This path has not been tested using a real identity.

Same-user malware with equivalent access, administrators, and apps with Accessibility or screen-recording permissions can observe or control the owner UI. The helper does not defend against those actors. Do not claim a sandbox account is authenticated based on the browser-opened result.

Apple’s [TN3137](https://developer.apple.com/documentation/technotes/tn3137-on-mac-keychains) describes the data-protection Keychain, access groups, and embedded profile requirement. This prototype does not migrate legacy file-based Keychain items. Offline tests never contact real Keychain, profiles, or endpoints.

Secret checks fail closed when the caller enables known CFNetwork, URL-loading, TLS key-log, dynamic-loader, activity-log or proxy environment switches. The transport disables configured proxies, cookies and credential storage. This is not a guarantee against unknown system diagnostics, privileged software, or same-user processes with equivalent access.

The signing script copies only the manifest, helper and policy Swift sources, and the package test source to private scratch. It hashes the copied bytes and refuses a digest mismatch before profile decoding or compilation. Calculate the expected digest in a trusted, independently reviewed environment, record it separately, and pass the 64 lowercase hex digits as the fourth argument. The digest is SHA-256 over this exact ordered inventory, with each UTF-8 relative path and file content prefixed by its own unsigned 8-byte big-endian length:

```python
import hashlib, pathlib
root = pathlib.Path("/absolute/path/to/reviewed/portable")
paths = ["Package.swift", "Sources/Policy/Policy.swift", "Sources/Helper/main.swift", "Sources/Helper/VariableActions.swift", "Tests/PolicyTests/PolicyTests.swift"]
h = hashlib.sha256()
for name in paths:
    path, data = name.encode(), (root / name).read_bytes()
    h.update(len(path).to_bytes(8, "big")); h.update(path)
    h.update(len(data).to_bytes(8, "big")); h.update(data)
print(h.hexdigest())
```

Trust the launcher script, Apple system tools and selected Xcode toolchain independently before signing. The build uses system tool paths and a clean environment for compiler and signing calls; it cannot protect the trusted launcher, temporary files, selected developer tools, or owner UI from a malicious same-user process. Review source, launcher and digest independently; a digest supplied by an untrusted caller is not approval.
