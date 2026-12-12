public class Fmt {
  public static String format(int n) {
    return String.format("%,d", n);
  }

  public static String format(String s) {
    String t = s.trim();
    if (t.isEmpty()) {
      return "-";
    }
    return t;
  }

  public static String format(double d) {
    return String.format("%.2f", d);
  }

  public static String join(String a, String b) {
    StringBuilder sb = new StringBuilder(a);
    sb.append(", ");
    sb.append(b);
    return sb.toString();
  }
}
