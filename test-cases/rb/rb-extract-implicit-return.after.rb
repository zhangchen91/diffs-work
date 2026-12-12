class Invoice
  def total
    subtotal = items.sum(&:price)
    tax = subtotal * rate
    subtotal + tax
  end
end
