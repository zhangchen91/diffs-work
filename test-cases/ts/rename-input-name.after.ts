interface FieldProps {
  label: string;
}

export function mount(p: FieldProps) {
  const input = document.createElement('input');
  input.label = p.label;
  return input;
}
