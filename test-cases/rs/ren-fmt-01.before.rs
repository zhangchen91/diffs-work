fn f(count: u32) -> String {
    let s = format!("{count}");
    s + &count.to_string()
}
