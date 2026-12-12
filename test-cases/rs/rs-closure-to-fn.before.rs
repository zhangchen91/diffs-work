fn names(users: &[User]) -> Vec<String> {
    users.iter().map(full_name).collect()
}

fn full_name(u: &User) -> String {
    let first = u.first.trim();
    let last = u.last.trim();
    format!("{} {}", first, last)
}
