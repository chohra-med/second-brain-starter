import XCTest
@testable import Policy
final class PolicyTests: XCTestCase {
    func testFixedRequestOnly() {
        XCTAssertNotNil(Request.parse(["sandbox-sign-in-check"]))
        for args in [[], ["sandbox-sign-in-check", "--url", "https://example.com"], ["enroll"], ["sandbox-sign-in-check", "--debug"]] { XCTAssertNil(Request.parse(args)) }
    }
    func testOutputVocabulary() { XCTAssertEqual(Outcome.unavailable.rawValue, "unavailable") }
}
