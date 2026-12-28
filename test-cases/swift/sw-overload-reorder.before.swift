struct Circle {
    var radius: Double

    func scaled(by factor: Int) -> Circle {
        Circle(radius: radius * Double(factor))
    }

    func scaled(by factor: Double) -> Circle {
        Circle(radius: radius * factor)
    }

    func translated() -> Circle {
        Circle(radius: radius)
    }

    func area() -> Double {
        Double.pi * radius * radius
    }
}
