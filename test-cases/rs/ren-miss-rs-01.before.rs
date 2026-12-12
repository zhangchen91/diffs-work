enum Color {
    Crimson,
    Green,
}

fn name(c: Color) -> &'static str {
    match c {
        Color::Crimson => "red",
        Color::Green => "green",
    }
}
