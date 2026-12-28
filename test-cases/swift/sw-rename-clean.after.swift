struct Limits {
    let limit = 10

    func isWithin(_ n: Int) -> Bool {
        n < limit
    }

    func check(_ values: [Int]) -> Bool {
        values.allSatisfy { isWithin($0) }
    }
}
