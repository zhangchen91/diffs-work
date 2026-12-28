import Foundation

enum Platform {
#if os(Linux)
    static func name() -> String {
        let base = "linux"
        return base.uppercased()
    }

    static func version() -> Int {
        6
    }

    static func shell() -> String {
        "/bin/sh"
    }
#else
    static func name() -> String {
        "darwin"
    }
#endif
}
