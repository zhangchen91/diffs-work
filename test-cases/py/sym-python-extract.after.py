def total(items):
    s = 0
    for i in items:
        s += i.price * i.qty
    tax = s * 0.2
    return s + tax
