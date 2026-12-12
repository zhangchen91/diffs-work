public class Invoice {
  private final List<Line> lines = new ArrayList<>();

  public String summary() {
    return "Total: " + computeTotal();
  }

  public boolean isLarge() {
    return computeTotal() > 10_000;
  }

  public long computeTotal() {
    long sum = 0;
    for (Line l : lines) {
      sum += l.amount();
    }
    return sum;
  }
}
