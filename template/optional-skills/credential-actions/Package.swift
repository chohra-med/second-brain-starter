// swift-tools-version: 5.9
import PackageDescription
let package = Package(name: "CredentialActions", platforms: [.macOS(.v12)], products: [.executable(name: "credential-actions", targets: ["Helper"])], targets: [.target(name: "Policy"), .executableTarget(name: "Helper", dependencies: ["Policy"]), .testTarget(name: "PolicyTests", dependencies: ["Policy"])])
