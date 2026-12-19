module Limits
  MAX = 10

  def self.ok?(n)
    n <= MAX
  end

  def self.cap(n)
    [n, MAX].min
  end
end
