<?php
class Invoice
{
    public function total(): float
    {
        $sum = $this->subtotal();
        if ($this->discount > 0) {
            $sum -= $sum * $this->discount / 100;
        }
        return round($sum, 2);
    }

    private function subtotal(): float
    {
        $sum = 0.0;
        foreach ($this->lines as $line) {
            $sum += $line->qty * $line->price;
        }
        return $sum;
    }
}
