export function Button({ label, onClick, disabled }: Props) {
  return (
    <button
      className="btn btn-primary"
      onClick={onClick}
      disabled={disabled}
      type="button"
    >
      {label}
    </button>
  );
}
