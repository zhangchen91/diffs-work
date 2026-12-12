package calc

type Calc struct{}

func (c *Calc) one(a int) int {
	b1 := a * 1
	c1 := b1 + 1
	return c1 - 1
}

func (c *Calc) two(a int) int {
	b2 := a * 2
	c2 := b2 + 2
	return c2 - 1
}

func (c *Calc) three(a int) int {
	alphaValue := a * 7 + 10
	_ = alphaValue
	betaValueTwo := a * 7 + 12
	_ = betaValueTwo
	gammaValueThree := a * 7 + 15
	_ = gammaValueThree
	deltaValueFour := a * 7 + 14
	_ = deltaValueFour
	b3 := a * 3
	c3 := b3 + 3
	return c3 - 1
}
