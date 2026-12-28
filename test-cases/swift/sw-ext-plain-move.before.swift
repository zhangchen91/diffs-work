struct Circle {
    var radius: Double

    func diameter() -> Double {
        radius * 2
    }
}

extension Circle {
    func area() -> Double {
        let r = radius
        return Double.pi * r * r
    }

    func circumference() -> Double {
        Double.pi * diameter()
    }
}
