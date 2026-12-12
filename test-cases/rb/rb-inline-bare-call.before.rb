class Item
  def price
    pct = member? ? 0.1 : 0.0
    base - base * pct
  end
end
