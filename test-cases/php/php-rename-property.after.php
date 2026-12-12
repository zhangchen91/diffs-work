<?php
class Counter
{
    private int $total = 0;

    public function increment(): void
    {
        $this->total++;
    }

    public function value(): int
    {
        return $this->total;
    }
}
