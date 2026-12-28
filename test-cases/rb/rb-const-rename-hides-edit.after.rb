module Limits
  LIMIT = 10

  def self.ok?(n)
    n < LIMIT
  end

  def self.cap(n)
    [n, LIMIT].min
  end
end
