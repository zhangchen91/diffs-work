package demo

fun Int.shout(): String {
    val loud = toString()
    return loud + "!!"
}

fun whisper(s: String): String {
    val quiet = s.lowercase()
    return quiet + "..."
}

fun String.shout(): String {
    val loud = uppercase()
    return loud + "!"
}
