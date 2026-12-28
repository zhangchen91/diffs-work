class Counter {
  private total = 0;
  inc() {
    this.total += 2;
  }
  get() {
    return this.total;
  }
}
