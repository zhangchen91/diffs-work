package demo

class Cart(val items: List<Item>) {
    fun total(): Double {
        val sum = items
            .filter { it.qty > 0 }
            .sumOf { it.price * it.qty }
        val discount = if (sum > 100.0) sum * 0.1 else 0.0
        return sum - discount
    }
}

data class Item(val price: Double, val qty: Int)
