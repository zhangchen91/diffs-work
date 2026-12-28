final class Paths {
  static String join(String a, String b) {
    return a.endsWith("/") ? a + b : a + "/" + b;
  }

  private static String strip(String p) {
    int end = p.length();
    while (end > 0 && p.charAt(end - 1) == '/') {
      end--;
    }
    return p.substring(0, end);
  }
}

final class Urls {
  static String host(String url) {
    return url.split("/")[2];
  }
}
