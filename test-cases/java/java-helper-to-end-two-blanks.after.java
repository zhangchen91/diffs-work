public class Parser {
  private final String input;
  private int pos;

  public Parser(String input) {
    this.input = input;
  }

  public int parseNumber() {
    int start = pos;
    while (pos < input.length() && Character.isDigit(peek())) {
      pos++;
    }
    return Integer.parseInt(input.substring(start, pos));
  }

  public boolean atEnd() {
    return pos >= input.length();
  }

  private char peek() {
    return input.charAt(pos);
  }
}
