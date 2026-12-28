class View {
  onClick = (e) => {
    const x = e.clientX - this.rect.left;
    const y = e.clientY - this.rect.top;
    this.select(x, y);
  };
}
