struct Cart {
    var prices: [Int]

    func total() -> Int {
        sum(prices)
    }

    private func sum(_ values: [Int]) -> Int {
        var t = 0
        for v in values { t += v }
        return t
    }
}
