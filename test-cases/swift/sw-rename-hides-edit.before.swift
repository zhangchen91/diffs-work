struct Limits {
    let limit = 10

    func ok(_ n: Int) -> Bool {
        n < limit
    }
}
