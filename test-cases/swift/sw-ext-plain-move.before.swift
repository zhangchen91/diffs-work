struct Circle {
    var radius: Double

    func area() -> Double {
        let r = radius
        return Double.pi * r * r
    }

    func diameter() -> Double {
        radius * 2
    }
}

extension Circle {
    func circumference() -> Double {
        Double.pi * diameter()
    }
}
