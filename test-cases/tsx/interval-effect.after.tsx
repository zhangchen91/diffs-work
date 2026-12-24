function usePolling(refetch: () => void) {
  useEffect(() => {
    const id = setInterval(() => refetch(), 30_000);
    return () => clearInterval(id);
  }, [refetch]);
}

export function Clock({ refetch }: { refetch: () => void }) {
  usePolling(refetch);
  return <time>{new Date().toLocaleTimeString()}</time>;
}
