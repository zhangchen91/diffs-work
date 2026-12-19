package p

type Cache struct {
	count int
}

func (c *Cache) Add() {
	c.count--
}

func (c *Cache) Len() int {
	return c.count
}
