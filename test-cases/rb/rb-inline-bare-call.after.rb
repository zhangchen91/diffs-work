class Item
  def price
    base - discount
  end

  def discount
    pct = member? ? 0.1 : 0.0
    base * pct
  end
end
