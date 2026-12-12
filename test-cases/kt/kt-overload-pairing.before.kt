package demo

class Vec(var x: Double, var y: Double) {
    fun scale(by: Double) {
        x *= by
        y *= by
    }

    fun length(): Double {
        val sq = x * x + y * y
        return Math.sqrt(sq)
    }

    fun flip() {
        x = -x
        y = -y
    }

    fun scale(by: Int) {
        x *= by
        y *= by
    }
}
