package calc

type Calc struct{}

func (c *Calc) one(a int) int {
	b1 := a * 1
	c1 := b1 + 1
	return c1 - 1
}

func (c *Calc) four(a int) int {
	b4 := a * 4
	c4 := b4 + 4
	return c4 - 1
}

func (c *Calc) five(a int) int {
	b5 := a * 5
	c5 := b5 + 5
	return c5 - 1
}
