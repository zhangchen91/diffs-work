<?php
class Prices
{
    public function withTax(array $prices): array
    {
        return array_map(fn($p) => $this->gross($p), $prices);
    }

    private function gross(float $p): float
    {
        return round($p * 1.2, 2);
    }
}
