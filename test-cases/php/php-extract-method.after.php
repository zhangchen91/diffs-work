<?php
class Invoice
{
    public function total(): float
    {
        $sum = 0.0;
        foreach ($this->lines as $line) {
            $sum += $line->qty * $line->price;
        }
        if ($this->discount > 0) {
            $sum -= $sum * $this->discount / 100;
        }
        return round($sum, 2);
    }
}
