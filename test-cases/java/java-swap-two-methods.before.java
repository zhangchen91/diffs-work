public class Shapes {
  public static double area(double w, double h) {
    return w * h;
  }

  public static double perimeter(double w, double h) {
    double twiceW = 2 * w;
    double twiceH = 2 * h;
    double sum = twiceW + twiceH;
    return sum;
  }
}
