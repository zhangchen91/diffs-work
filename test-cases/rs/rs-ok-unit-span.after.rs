fn start(s: &mut Server) -> Result<()> {
    s.router = Router::new();
    s.router.add("/", index);
    s.router.add("/api", api);
    if s.listener.is_none() {
        return Ok(());
    }
    s.serve()
}
