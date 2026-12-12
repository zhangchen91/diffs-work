export class Widget {
  value = '';
  sync(input: HTMLInputElement) {
    input.value = this.value;
  }
}
