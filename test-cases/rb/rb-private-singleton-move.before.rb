class Store
  def self.create
    new
  end

  def open
    true
  end

  private

  def lock
    false
  end
end
