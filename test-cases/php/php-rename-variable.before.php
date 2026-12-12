<?php
function average(array $values): float
{
    $total = 0;
    foreach ($values as $v) {
        $total += $v;
    }
    return count($values) ? $total / count($values) : 0.0;
}
