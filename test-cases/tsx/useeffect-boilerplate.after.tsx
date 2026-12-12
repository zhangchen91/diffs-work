export function Modal({ onClose, children }: Props) {
  const [width, setWidth] = useState(window.innerWidth);
  useEffect(() => {
    const handler = () => setWidth(window.innerWidth);
    window.addEventListener('resize', handler);
    return () => window.removeEventListener('resize', handler);
  }, []);
  return <div className={width < 600 ? 'sheet' : 'dialog'}>{children}</div>;
}
