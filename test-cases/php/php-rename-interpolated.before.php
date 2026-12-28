<?php
function greet(string $person): string
{
    $upper = strtoupper($person);
    return "Hello {$person}, or $upper";
}
