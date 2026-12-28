package demo

class Cart(val items: List<Item>) {
    fun total(): Double {
        val sum = subtotal()
        val discount = if (sum > 100.0) sum * 0.1 else 0.0
        return sum - discount
    }

    private fun subtotal() = items
        .filter { it.qty > 0 }
        .sumOf { it.price * it.qty }
}

data class Item(val price: Double, val qty: Int)
