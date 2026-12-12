export class Widget {
  text = '';
  sync(input: HTMLInputElement) {
    input.text = this.text;
  }
}
