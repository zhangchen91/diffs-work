package demo

fun fmt(amount: Long): String {
    val whole = amount / 100
    val frac = amount % 100
    return "$whole.${frac.toString().padStart(2, '0')}"
}

fun receipt(total: Long, tax: Long): String {
    val a = fmt(total)
    val b = fmt(tax)
    return "total $a (tax $b)"
}
