package demo

class Invoice(val lines: List<Line>, val rate: Double) {
    fun due(): Double {
        val net = netAmount()
        val tax = net * rate
        return net + tax
    }

    private fun netAmount() = lines
        .filterNot { it.void }
        .sumOf { it.amount }
}

data class Line(val amount: Double, val void: Boolean)
