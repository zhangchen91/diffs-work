<?php
class Prices
{
    public function withTax(array $prices): array
    {
        return array_map(fn($p) => round($p * 1.2, 2), $prices);
    }
}
