struct Limits {
    let limit = 10

    func fits(_ n: Int) -> Bool {
        n < limit
    }

    func check(_ values: [Int]) -> Bool {
        values.allSatisfy { fits($0) }
    }
}
