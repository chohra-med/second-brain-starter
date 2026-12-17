import Foundation
import AppKit
import Security
import LocalAuthentication

// Each item binds one public alias to one owner-approved staging endpoint and token.
// This file never accepts endpoint or token data from the command line.
struct VariableRecord: Codable, Equatable {
    let endpoint: String
    let token: String
}
enum VariableStatus: String { case ok, unauthorized, unavailable }
protocol VariableStore {
    func read(_ alias: String) -> VariableRecord?
    func save(_ alias: String, _ record: VariableRecord) -> Bool
    func remove(_ alias: String) -> Bool
}
protocol VariableTransport { func status(endpoint: URL, token: String) -> Int? }
enum VariablePolicy {
    static func validAlias(_ alias: String) -> Bool {
        let bytes = Array(alias.utf8)
        return !bytes.isEmpty && bytes.count <= 48 && bytes.allSatisfy { (97...122).contains($0) || (48...57).contains($0) || $0 == 45 }
    }
    static func endpoint(_ input: String) -> URL? {
        guard input.utf8.count <= 2048, input.utf8.allSatisfy({ $0 >= 33 && $0 < 127 }),
              let c = URLComponents(string: input), c.scheme == "https", let host = c.host,
              host == host.lowercased(), c.user == nil, c.password == nil, c.port == nil,
              c.query == nil, c.fragment == nil, !c.percentEncodedPath.isEmpty,
              c.percentEncodedPath.first == "/", !c.percentEncodedPath.contains("%"),
              !c.percentEncodedPath.contains("//"), !c.percentEncodedPath.split(separator: "/").contains(where: { $0 == "." || $0 == ".." }),
              host.utf8.allSatisfy({ (97...122).contains($0) || (48...57).contains($0) || $0 == 45 || $0 == 46 }),
              !host.hasPrefix("."), !host.hasSuffix("."), !host.contains(".."),
              let url = c.url, url.absoluteString == input else { return nil }
        return url
    }
    static func validToken(_ token: String) -> Bool {
        let b = Array(token.utf8)
        return !b.isEmpty && b.count <= 4096 && b.allSatisfy { (65...90).contains($0) || (97...122).contains($0) || (48...57).contains($0) || [45,46,95,126,43,47,61].contains($0) }
    }
    static func safeEnvironment(_ environment: [String: String]) -> Bool {
        let forbidden = ["CFNETWORK", "NSURL", "NSURL", "SSLKEYLOGFILE", "DYLD_", "OS_ACTIVITY", "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY"]
        return !environment.keys.contains { key in forbidden.contains { key.uppercased().hasPrefix($0) } }
    }
    static func check(alias: String, store: VariableStore, transport: VariableTransport, environment: [String: String] = ProcessInfo.processInfo.environment) -> VariableStatus {
        guard safeEnvironment(environment), validAlias(alias), let record = store.read(alias), let url = endpoint(record.endpoint), validToken(record.token), let code = transport.status(endpoint: url, token: record.token) else { return .unavailable }
        switch code { case 200...299: return .ok; case 401, 403: return .unauthorized; default: return .unavailable }
    }
}

private final class StatusDelegate: NSObject, URLSessionDataDelegate {
    let endpoint: URL
    let done = DispatchSemaphore(value: 0)
    let lock = NSLock()
    private var code: Int?
    init(endpoint: URL) { self.endpoint = endpoint }
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse, completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        lock.lock()
        if let http = response as? HTTPURLResponse, http.url == endpoint { code = http.statusCode }
        lock.unlock()
        // Stop before consuming any response body.
        completionHandler(.cancel); done.signal()
    }
    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) { done.signal() }
    func result() -> Int? { lock.lock(); defer { lock.unlock() }; return code }
}
struct PinnedStatusTransport: VariableTransport {
    func status(endpoint: URL, token: String) -> Int? {
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil; config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.httpCookieStorage = nil; config.httpShouldSetCookies = false
        config.urlCredentialStorage = nil
        config.connectionProxyDictionary = ["HTTPEnable": 0, "HTTPSEnable": 0, "SOCKSEnable": 0]
        config.timeoutIntervalForRequest = 10; config.timeoutIntervalForResource = 15
        let delegate = StatusDelegate(endpoint: endpoint)
        let session = URLSession(configuration: config, delegate: delegate, delegateQueue: nil)
        defer { session.invalidateAndCancel() }
        var request = URLRequest(url: endpoint); request.httpMethod = "GET"
        request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        let task = session.dataTask(with: request); task.resume()
        guard delegate.done.wait(timeout: .now() + 16) == .success else { task.cancel(); return nil }
        return delegate.result()
    }
}
struct VariableKeychain: VariableStore {
    private func query(_ alias: String) -> [String: Any]? {
        guard let group = trustedAccessGroup() else { return nil }
        return [kSecClass as String: kSecClassGenericPassword,
                kSecAttrService as String: "org.credentialactions.staging-variable",
                kSecAttrAccount as String: alias,
                kSecAttrAccessGroup as String: group,
                kSecAttrSynchronizable as String: false,
                kSecUseDataProtectionKeychain as String: true]
    }
    private func ownerPresent() -> Bool {
        let context = LAContext(); let done = DispatchSemaphore(value: 0)
        let lock = NSLock(); var approved = false
        context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "Authorize this staging variable change") { success, _ in
            lock.lock(); approved = success; lock.unlock(); done.signal()
        }
        guard done.wait(timeout: .now() + 60) == .success else { context.invalidate(); return false }
        lock.lock(); defer { lock.unlock() }; return approved
    }
    func read(_ alias: String) -> VariableRecord? {
        guard VariablePolicy.validAlias(alias), var q = query(alias) else { return nil }
        let context = LAContext(); context.interactionNotAllowed = true
        q[kSecUseAuthenticationContext as String] = context
        q[kSecReturnData as String] = true; q[kSecMatchLimit as String] = kSecMatchLimitOne
        var value: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &value) == errSecSuccess, let data = value as? Data else { return nil }
        return try? JSONDecoder().decode(VariableRecord.self, from: data)
    }
    func save(_ alias: String, _ record: VariableRecord) -> Bool {
        guard VariablePolicy.validAlias(alias), VariablePolicy.endpoint(record.endpoint) != nil,
              VariablePolicy.validToken(record.token), let data = try? JSONEncoder().encode(record),
              let q = query(alias), ownerPresent() else { return false }
        let update: [String: Any] = [kSecValueData as String: data, kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        let status = SecItemUpdate(q as CFDictionary, update as CFDictionary)
        if status == errSecSuccess { return true }
        guard status == errSecItemNotFound else { return false }
        var add = q; add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        let added = SecItemAdd(add as CFDictionary, nil)
        if added == errSecSuccess { return true }
        // A concurrent add is updated atomically within the same signed app group.
        return added == errSecDuplicateItem && SecItemUpdate(q as CFDictionary, update as CFDictionary) == errSecSuccess
    }
    func remove(_ alias: String) -> Bool {
        guard VariablePolicy.validAlias(alias), let q = query(alias), ownerPresent() else { return false }
        let result = SecItemDelete(q as CFDictionary)
        return result == errSecSuccess || result == errSecItemNotFound
    }
}
enum VariableActions {
    static func runCLI(_ args: [String]) -> Int32 {
        guard args.count == 2, args[0] == "check-variable", trustedIdentity() else { print(VariableStatus.unavailable.rawValue); return 1 }
        let result = VariablePolicy.check(alias: args[1], store: VariableKeychain(), transport: PinnedStatusTransport())
        print(result.rawValue); return result == .ok ? 0 : 1
    }
}
enum VariableOwner {
    // Called only after the owner identity and device-owner authentication gates.
    static func show() {
        let choice = NSAlert(); choice.messageText = "Staging variable"
        choice.informativeText = "Allow a status check to send a bearer token to one exact staging HTTPS endpoint. The agent can request only the public alias and receives only a status."
        choice.addButton(withTitle: "Enroll or update"); choice.addButton(withTitle: "Revoke"); choice.addButton(withTitle: "Cancel")
        let selected = choice.runModal(); guard selected != .alertThirdButtonReturn else { return }
        let form = NSAlert(); form.messageText = selected == .alertFirstButtonReturn ? "Approve staging endpoint" : "Revoke staging variable"
        form.informativeText = "Use a public lowercase alias. Confirm this exact HTTPS endpoint is a read-only staging status check."
        let box = NSStackView(); box.orientation = .vertical; box.spacing = 8; box.frame = NSRect(x: 0, y: 0, width: 420, height: 90)
        let alias = NSTextField(); alias.placeholderString = "Public alias"; box.addArrangedSubview(alias)
        let endpoint = NSTextField(); endpoint.placeholderString = "Exact staging HTTPS endpoint"; let token = NSSecureTextField(); token.placeholderString = "Bearer token"
        if selected == .alertFirstButtonReturn { box.addArrangedSubview(endpoint); box.addArrangedSubview(token) }
        form.accessoryView = box; form.addButton(withTitle: "Confirm"); form.addButton(withTitle: "Cancel")
        guard form.runModal() == .alertFirstButtonReturn else { token.stringValue = ""; return }
        let store = VariableKeychain()
        let success = selected == .alertFirstButtonReturn ? store.save(alias.stringValue, VariableRecord(endpoint: endpoint.stringValue, token: token.stringValue)) : store.remove(alias.stringValue)
        token.stringValue = ""
        let result = NSAlert(); result.messageText = success ? "Saved" : "Unavailable"; result.informativeText = success ? "The staging variable was updated." : "The operation failed or the input was invalid."; result.runModal()
    }
}
