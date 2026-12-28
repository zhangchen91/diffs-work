interface Props {
  title: string;
}

function render(p: Props, doc: Document) {
  document.title = doc.title;
  return p.title;
}
