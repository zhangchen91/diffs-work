<?php
namespace App\Billing;

function tax(int $cents): int
{
    $rate = rate();
    return intdiv($cents * $rate, 100);
}

function rate(): int
{
    return 20;
}

namespace App\Shipping;

function fee(): int
{
    return 5;
}
