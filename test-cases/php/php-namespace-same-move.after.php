<?php
namespace App\Billing;

function rate(): int
{
    return 20;
}

function tax(int $cents): int
{
    $rate = rate();
    return intdiv($cents * $rate, 100);
}

namespace App\Shipping;

function fee(): int
{
    return 5;
}
