package demo

object Defaults {
    const val PORT = 8080
}

fun port(): Int = Defaults.PORT
