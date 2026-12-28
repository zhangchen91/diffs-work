public class Session {
  private final Clock clock;
  private long lastSeen;

  public Session(Clock clock) {
    this.clock = clock;
  }

  private boolean expired(long ttl) {
    return clock.millis() - lastSeen > ttl;
  }

  public void touch() {
    lastSeen = clock.millis();
  }

  public boolean check(long ttl) {
    if (expired(ttl)) {
      return false;
    }
    touch();
    return true;
  }
}
