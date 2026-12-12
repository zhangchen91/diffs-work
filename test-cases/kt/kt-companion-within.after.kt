package demo

class Money(val cents: Long) {
    fun plus(other: Money): Money = Money(cents + other.cents)

    companion object {
        fun ofDollars(d: Long): Money {
            val cents = d * 100
            return Money(cents)
        }

        fun parse(s: String): Money {
            val parts = s.split(".")
            val dollars = parts[0].toLong()
            val cents = parts.getOrNull(1)?.toLong() ?: 0L
            return Money(dollars * 100 + cents)
        }

        val ZERO = Money(0)
    }
}
