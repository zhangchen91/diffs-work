fn names(users: &[User]) -> Vec<String> {
    users
        .iter()
        .map(|u| {
            let first = u.first.trim();
            let last = u.last.trim();
            format!("{} {}", first, last)
        })
        .collect()
}
