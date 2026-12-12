def subtotal(items):
    s = 0
    for i in items:
        s += i.price * i.qty
    return s


def total(items):
    s = subtotal(items)
    tax = s * 0.2
    return s + tax
