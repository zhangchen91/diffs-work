package demo

fun formatCents(amount: Long): String {
    val whole = amount / 100
    val frac = amount % 100
    return "$whole.${frac.toString().padStart(2, '0')}"
}

fun receipt(total: Long, tax: Long): String {
    val a = formatCents(total)
    val b = formatCents(tax + total)
    return "total $a (tax $b)"
}
