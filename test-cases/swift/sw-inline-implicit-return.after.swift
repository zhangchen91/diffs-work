struct Cart {
    var prices: [Int]

    func total() -> Int {
        var t = 0
        for v in prices { t += v }
        return t
    }
}
