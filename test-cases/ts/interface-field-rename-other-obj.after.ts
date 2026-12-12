interface Props {
  heading: string;
}

function render(p: Props, doc: Document) {
  document.heading = doc.heading;
  return p.heading;
}
