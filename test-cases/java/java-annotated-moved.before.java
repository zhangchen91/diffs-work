public class Store {
  private final Map<String, String> data = new HashMap<>();

  public void put(String key, String value) {
    data.put(key, value);
  }

  @Override
  public String toString() {
    return "Store" + data;
  }

  /**
   * Returns the stored value.
   *
   * @param key the key to look up
   * @return the value, or null
   */
  @Nullable
  @Deprecated
  public String get(String key) {
    return data.get(key);
  }
}
