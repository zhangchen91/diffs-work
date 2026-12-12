package demo

class Invoice(val lines: List<Line>, val rate: Double) {
    fun due(): Double {
        val net = lines
            .filterNot { it.void }
            .sumOf { it.amount }
        val tax = net * rate
        return net + tax
    }
}

data class Line(val amount: Double, val void: Boolean)
