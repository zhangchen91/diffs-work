class Invoice
  def total
    subtotal = items.sum(&:price)
    with_tax(subtotal)
  end

  def with_tax(subtotal)
    tax = subtotal * rate
    subtotal + tax
  end
end
