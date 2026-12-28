<?php
class Cart
{
    public function add(Item $item): void
    {
        $this->items[] = $item;
        $this->dirty = true;
    }

    public function total(): int
    {
        $sum = 0;
        foreach ($this->items as $item) {
            $sum += $item->price;
        }
        return $sum;
    }

    public function clear(): void
    {
        $this->items = [];
    }
}
