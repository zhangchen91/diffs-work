package demo

fun parseAll(text: String): Map<String, String> {
    return text.lines()
        .filter { it.isNotBlank() }
        .associate { parseLine(it) }
}

fun main() {
    println(parseAll("a=1\nb=2"))
}

fun parseLine(line: String): Pair<String, String> {
    val idx = line.indexOf('=')
    val key = line.substring(0, idx).trim()
    val value = line.substring(idx + 1).trim()
    return key to value
}
