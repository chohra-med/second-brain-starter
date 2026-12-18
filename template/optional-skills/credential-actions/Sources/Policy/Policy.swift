import Foundation
public enum Outcome: String { case unavailable }
public enum Operation { case sandboxSignInCheck }
public enum Request {
    public static func parse(_ args: [String]) -> Operation? {
        args == ["sandbox-sign-in-check"] ? .sandboxSignInCheck : nil
    }
}
