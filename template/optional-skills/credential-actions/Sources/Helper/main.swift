import Foundation
import AppKit
import Security
import LocalAuthentication
import Policy

// Provision by changing this constant in reviewed source before signing. Empty disables real operations.
func trustedAccessGroup() -> String? {
    guard let provisionedTeamID = Bundle.main.object(forInfoDictionaryKey: "CredentialActionsTeamID") as? String,
          provisionedTeamID.count == 10,
          provisionedTeamID.utf8.allSatisfy({ (48...57).contains($0) || (65...90).contains($0) }) else { return nil }
    var code: SecCode?
    guard SecCodeCopySelf([], &code) == errSecSuccess, let code else { return nil }
    guard !ProcessInfo.processInfo.environment.keys.contains(where: { $0.hasPrefix("DYLD_") }) else { return nil }
    var staticCode: SecStaticCode?
    guard SecCodeCopyStaticCode(code, [], &staticCode) == errSecSuccess, let staticCode else { return nil }
    var rawInfo: CFDictionary?
    guard SecCodeCopySigningInformation(staticCode, SecCSFlags(rawValue: kSecCSSigningInformation), &rawInfo) == errSecSuccess,
          let info = rawInfo as? [String: Any], let flags = info[kSecCodeInfoFlags as String] as? NSNumber,
          flags.uint32Value & 0x10000 != 0 else { return nil }
    let entitlements = info[kSecCodeInfoEntitlementsDict as String] as? [String: Any] ?? [:]
    guard Set(entitlements.keys) == Set(["com.apple.application-identifier", "keychain-access-groups"]) else { return nil }
    let group = provisionedTeamID + ".org.credentialactions.helper"
    guard entitlements["com.apple.application-identifier"] as? String == group,
          entitlements["keychain-access-groups"] as? [String] == [group] else { return nil }
    // Enforce a certificate-backed Apple code-signing chain, the exact team and identifier.
    let requirementText = "anchor apple generic and identifier \"org.credentialactions.helper\" and certificate leaf[subject.OU] = \"\(provisionedTeamID)\""
    var requirement: SecRequirement?
    guard SecRequirementCreateWithString(requirementText as CFString, [], &requirement) == errSecSuccess, let requirement else { return nil }
    guard SecCodeCheckValidity(code, [], requirement) == errSecSuccess,
          SecStaticCodeCheckValidity(staticCode, SecCSFlags(rawValue: kSecCSStrictValidate), requirement) == errSecSuccess else { return nil }
    return group
}
func trustedIdentity() -> Bool { trustedAccessGroup() != nil }
final class Owner: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ notification: Notification) {
        guard trustedIdentity() else { let alert = NSAlert(); alert.messageText = "Unavailable"; alert.informativeText = "Provision and review the signed helper before use."; alert.runModal(); NSApp.terminate(nil); return }
        VariableOwner.show(); NSApp.terminate(nil)
    }
}
let args = Array(CommandLine.arguments.dropFirst())
if !args.isEmpty {
    if args.first == "check-variable" { exit(VariableActions.runCLI(args)) }
    guard Request.parse(args) != nil else { print(Outcome.unavailable.rawValue); exit(1) }
    let url = URL(string: "https://www.sandbox.paypal.com/signin")!
    NSWorkspace.shared.open(url, configuration: NSWorkspace.OpenConfiguration()) { app, error in
        if app != nil && error == nil { print("browser-opened"); exit(0) }
        print(Outcome.unavailable.rawValue); exit(1)
    }
    RunLoop.main.run()
}
let app = NSApplication.shared; let owner = Owner(); app.delegate = owner; app.setActivationPolicy(.regular); app.activate(ignoringOtherApps: true); app.run()
