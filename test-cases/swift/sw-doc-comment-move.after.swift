struct Parser {
    func trim(_ s: String) -> String {
        s.trimmingCharacters(in: .whitespaces)
    }

    func lower(_ s: String) -> String {
        s.lowercased()
    }

    /**
     Splits the input on commas.
     - Parameter text: the raw line.
     */
    func split(_ text: String) -> [String] {
        text.split(separator: ",").map(String.init)
    }
}
