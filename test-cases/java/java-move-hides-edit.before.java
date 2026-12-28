public class Stats {
  private final int[] values;

  public Stats(int[] values) {
    this.values = values;
  }

  public int count() {
    return values.length;
  }

  public int max() {
    int m = Integer.MIN_VALUE;
    for (int v : values) {
      m = Math.max(m, v);
    }
    return m;
  }

  public int min() {
    int m = Integer.MIN_VALUE;
    for (int v : values) {
      m = Math.min(m, v);
    }
    return m;
  }
}
