function usePosts(id: string) {
  const [posts, setPosts] = useState<Post[]>([]);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/users/${id}/posts`, { signal: ctrl.signal }).then((r) => r.json()).then(setPosts);
    return () => ctrl.abort();
  }, [id]);
  return posts;
}

export function Profile({ id, user }: { id: string; user: User }) {
  const posts = usePosts(id);
  return <h1>{user.name} ({posts.length})</h1>;
}
