class View {
  onClick = (e) => {
    const [x, y] = this.local(e);
    this.select(x, y);
  };

  local(e) {
    const x = e.clientX - this.rect.left;
    const y = e.clientY - this.rect.top;
    return [x, y];
  }
}
