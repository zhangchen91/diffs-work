struct Circle {
    var radius: Double
}

// MARK: - Geometry

extension Circle {
    func area() -> Double {
        let r = radius
        return Double.pi * r * r
    }

    func diameter() -> Double {
        radius * 2
    }
}

// MARK: - Formatting

extension Circle {
    func label() -> String {
        "r=\(radius)"
    }
}
