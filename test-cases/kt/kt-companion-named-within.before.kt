package demo

class User(val name: String, val age: Int) {
    companion object Factory {
        fun named(name: String): User = User(name, 0)

        fun adult(name: String): User {
            val age = 18
            return User(name, age)
        }

        fun guest(): User {
            val label = "guest"
            return User(label, 0)
        }
    }
}
