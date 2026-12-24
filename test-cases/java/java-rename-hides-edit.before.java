public class Pricing {
  private final double rate;

  public Pricing(double rate) {
    this.rate = rate;
  }

  public double computeTotal(double net) {
    return net * (1 + rate);
  }

  public double quote(double net) {
    return computeTotal(net);
  }

  public double quoteRounded(double net) {
    return Math.round(computeTotal(net));
  }
}
