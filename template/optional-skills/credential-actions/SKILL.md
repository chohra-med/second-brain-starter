---
name: credential-actions
description: Use the native credential action for an owner-configured staging variable check or open PayPal sandbox buyer sign-in. Use when asked to check a staging variable or open the PayPal sandbox login.
---

# Credential actions

Do not use for production accounts, arbitrary endpoints, credential export, or general browser automation.

1. This is a security-review prototype. Do not install or activate the signed helper, enroll or use real secrets until independent review and owner-run acceptance are complete. Read the adjacent `README.md` for the exact supported commands, build, signing, owner setup and result contract. Variable checks require the signed and provisioned helper; report unavailable if it is not ready. The browser handoff does not require signing. Read `scripts/build-signed-app.sh` before following the README build procedure; do not run it without the owner-provisioned signing identity.
2. Once review and acceptance are complete, the owner configures each allowed public alias and staging endpoint in the native owner interface. Until then report the variable action unavailable. Never ask for a secret in chat, read secret files, pass secrets in arguments or environment variables, or invent an alias or endpoint. Follow the helper's documented owner-controlled setup and native prompts.
3. For a configured staging variable, run only the documented `check-variable <public-alias>` action. Report its enum, not any secret. Do not retry an uncertain result blindly.
4. For an explicitly requested PayPal sandbox buyer sign-in, use the documented `sandbox-sign-in-check` action if the helper is present. If no helper is present, open only `https://www.sandbox.paypal.com/signin` in the OS default browser. Report only whether the browser opened; this does not establish a successful login. The owner handles passwords and MFA.

Example: “Check the configured staging variable” selects this skill. A production sign-in does not.
