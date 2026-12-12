export class Counter {
  #value = 0;
  inc() {
    this.#value++;
    return this.#value;
  }
}
