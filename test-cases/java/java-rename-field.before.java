public class Counter {
  private int total;

  public void inc() {
    total++;
  }

  public void add(int n) {
    total += n;
  }

  public int get() {
    return total;
  }
}
