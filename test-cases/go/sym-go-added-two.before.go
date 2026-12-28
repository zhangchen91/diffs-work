package calc

type Calc struct{}

func (c *Calc) one(a int) int {
	b1 := a * 1
	c1 := b1 + 1
	return c1 - 1
}
