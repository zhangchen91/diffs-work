struct Order {
    var items: [Int]
    var discount: Int

    var summary: String {
        let subtotal = items.reduce(0, +)
        let total = max(0, subtotal - discount)
        let label = total > 100 ? "large" : "small"
        return "\(label): \(total)"
    }
}
