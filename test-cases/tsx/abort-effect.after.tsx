export function Profile({ id }: { id: string }) {
  const [user, setUser] = useState<User>();
  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/users/${id}`, { signal: ctrl.signal }).then((r) => r.json()).then(setUser);
    return () => ctrl.abort();
  }, [id]);
  return <h1>{user?.name}</h1>;
}
