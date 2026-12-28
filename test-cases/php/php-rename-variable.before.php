<?php
function average(array $values): float
{
    $sum = 0;
    foreach ($values as $v) {
        $sum += $v;
    }
    return count($values) ? $sum / count($values) : 0.0;
}
