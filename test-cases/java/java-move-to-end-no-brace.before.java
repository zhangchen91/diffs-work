public class Cart {
  private final List<Item> items = new ArrayList<>();

  public int count() {
    return items.size();
  }

  public boolean isEmpty() {
    return items.isEmpty();
  }

  public long total() {
    long sum = 0;
    for (Item i : items) {
      sum += i.price();
    }
    return sum;
  }
}
