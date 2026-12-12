export function Header({ title, subtitle }) {
  const el = <h1
    className="title"
    data-sub={subtitle}
  >{title}</h1>;
  return el;
}
