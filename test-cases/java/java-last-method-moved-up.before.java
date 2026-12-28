public class Timer {
  private long start;

  public void reset() {
    start = 0;
  }

  public void begin() {
    start = System.nanoTime();
  }

  public long elapsed() {
    long now = System.nanoTime();
    long diff = now - start;
    return diff / 1_000_000;
  }
}
