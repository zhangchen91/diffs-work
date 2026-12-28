struct Circle {
    var radius: Double
}

// MARK: - Geometry

extension Circle {
    func diameter() -> Double {
        radius * 2
    }
}

// MARK: - Formatting

extension Circle {
    func area() -> Double {
        let r = radius
        return Double.pi * r * r
    }

    func label() -> String {
        "r=\(radius)"
    }
}
