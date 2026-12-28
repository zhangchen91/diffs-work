class Store
  def open
    true
  end

  private

  def lock
    false
  end

  def self.create
    new
  end
end
