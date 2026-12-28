public class Pricing {
  private final double rate;

  public Pricing(double rate) {
    this.rate = rate;
  }

  public double calculateTotal(double net) {
    return net * (1 + rate);
  }

  public double quote(double net) {
    return calculateTotal(net);
  }

  public double quoteRounded(double net) {
    return Math.floor(calculateTotal(net));
  }
}
