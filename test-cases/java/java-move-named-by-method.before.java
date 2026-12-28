public class Order {
  private final double amount;

  public Order(double amount) {
    this.amount = amount;
  }

  public double tax() {
    return amount * 0.2;
  }

  public String describe() {
    StringBuilder sb = new StringBuilder();
    sb.append("Order of ");
    sb.append(amount);
    sb.append(" with tax ");
    sb.append(tax());
    return sb.toString();
  }
}
