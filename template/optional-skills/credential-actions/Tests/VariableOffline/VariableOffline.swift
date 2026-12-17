import Foundation

// Compile with VariableActions.swift, independently of the application entry point.
func trustedIdentity() -> Bool { false }
func trustedAccessGroup() -> String? { nil }
final class FakeStore: VariableStore {
    let records: [String: VariableRecord]
    var reads = 0
    init(records: [String: VariableRecord]) { self.records = records }
    func read(_ alias: String) -> VariableRecord? { reads += 1; return records[alias] }
    func save(_ alias: String, _ record: VariableRecord) -> Bool { false }
    func remove(_ alias: String) -> Bool { false }
}
final class FakeTransport: VariableTransport {
    var calls: [(URL, String)] = []; var response: Int?
    init(_ response: Int?) { self.response = response }
    func status(endpoint: URL, token: String) -> Int? { calls.append((endpoint, token)); return response }
}
@main struct Tests {
    static func main() {
        let a = VariableRecord(endpoint: "https://api.staging.example.com/status", token: "secret-A")
        let b = VariableRecord(endpoint: "https://api.sandbox.example.com/health", token: "secret-B")
        let store = FakeStore(records: ["one": a, "two": b]); let transport = FakeTransport(204)
        precondition(VariablePolicy.check(alias: "one", store: store, transport: transport, environment: ["CFNETWORK_DIAGNOSTICS": "3"]) == .unavailable)
        precondition(store.reads == 0 && transport.calls.isEmpty)
        precondition(VariablePolicy.check(alias: "one", store: store, transport: transport, environment: [:]) == .ok)
        precondition(transport.calls.count == 1 && transport.calls[0].0.absoluteString == a.endpoint && transport.calls[0].1 == a.token)
        precondition(VariablePolicy.check(alias: "two", store: store, transport: transport, environment: [:]) == .ok)
        precondition(transport.calls[1].0.absoluteString == b.endpoint && transport.calls[1].1 == b.token)
        for input in ["ONE", "../one", "one\n", "", String(repeating: "a", count: 49)] { precondition(VariablePolicy.check(alias: input, store: store, transport: transport, environment: [:]) == .unavailable) }
        precondition(transport.calls.count == 2)
        for input in ["http://api.staging.example.com/a", "https://user@api.staging.example.com/a", "https://api.staging.example.com/a?q=x", "https://api.staging.example.com/a#x", "https://api.staging.example.com/a%0d", "https://api.staging.example.com/a/../b"] { precondition(VariablePolicy.endpoint(input) == nil) }
        precondition(VariablePolicy.endpoint("https://api.example.com/status") != nil)
        for code in [300, 301, 302, 307, 308, 400, 404, 500] { transport.response = code; precondition(VariablePolicy.check(alias: "one", store: store, transport: transport, environment: [:]) == .unavailable) }
        transport.response = nil; precondition(VariablePolicy.check(alias: "one", store: store, transport: transport, environment: [:]) == .unavailable)
        transport.response = 401; precondition(VariablePolicy.check(alias: "one", store: store, transport: transport, environment: [:]) == .unauthorized)
        precondition(!VariablePolicy.validToken("bad\r\nheader"))
        precondition(![VariableStatus.ok.rawValue, VariableStatus.unauthorized.rawValue, VariableStatus.unavailable.rawValue].joined().contains("secret"))
        print("variable offline tests passed")
    }
}
