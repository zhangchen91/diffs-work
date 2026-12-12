public class Outer {
  private int size;

  static class Builder {
    private int size;

    Builder size(int s) {
      this.size = s;
      return this;
    }

    Outer build() {
      Outer o = new Outer();
      o.size = size;
      return o;
    }

    void validate() {
      if (size < 0) {
        throw new IllegalArgumentException("size");
      }
    }
  }
}
