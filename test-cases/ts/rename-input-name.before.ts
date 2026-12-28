interface FieldProps {
  name: string;
}

export function mount(p: FieldProps) {
  const input = document.createElement('input');
  input.name = p.name;
  return input;
}
