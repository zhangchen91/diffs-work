public class Invoice {
  private final List<Line> lines = new ArrayList<>();

  public String summary() {
    return "Total: " + calculateTotal();
  }

  public boolean isLarge() {
    return calculateTotal() > 10_000;
  }

  public long calculateTotal() {
    long sum = 0;
    for (Line l : lines) {
      sum += l.amount();
    }
    return sum;
  }
}
