package p

type Cache struct {
	size int
}

func (c *Cache) Add() {
	c.size++
}

func (c *Cache) Len() int {
	return c.size
}
