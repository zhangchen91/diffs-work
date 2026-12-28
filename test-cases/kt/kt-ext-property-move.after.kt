package demo

val Long.isEven: Boolean
    get() = this % 2L == 0L

fun describe(n: Int): String {
    val kind = if (n.isEven) "even" else "odd"
    return "$n is $kind"
}

val Int.isEven: Boolean
    get() = this % 2 == 0
