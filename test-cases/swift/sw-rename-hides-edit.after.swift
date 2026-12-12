struct Limits {
    let maxCount = 10

    func ok(_ n: Int) -> Bool {
        n <= maxCount
    }
}
