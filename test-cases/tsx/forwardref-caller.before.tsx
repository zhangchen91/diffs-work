export const TextInput = forwardRef<HTMLInputElement, Props>(function TextInput({ label, ...rest }, ref) {
  const [focused, setFocused] = useState(false);
  const onFocus = useCallback(() => setFocused(true), []);
  const onBlur = useCallback(() => setFocused(false), []);
  return (
    <label className={focused ? 'ring' : ''}>
      {label}
      <input ref={ref} onFocus={onFocus} onBlur={onBlur} {...rest} />
    </label>
  );
});
