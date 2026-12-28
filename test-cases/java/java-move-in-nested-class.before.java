public class Registry {
  private final Map<String, Entry> entries = new HashMap<>();

  public void add(String key, Entry e) {
    entries.put(key, e);
  }

  public static final class Entry {
    private final String label;
    private int hits;

    public Entry(String label) {
      this.label = label;
    }

    public void hit() {
      hits++;
    }

    public String render() {
      String head = label.toUpperCase();
      String tail = Integer.toString(hits);
      String joined = head + ":" + tail;
      return joined.trim();
    }
  }
}
