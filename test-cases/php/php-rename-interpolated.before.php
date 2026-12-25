<?php
function greet(string $name): string
{
    $upper = strtoupper($name);
    return "Hello {$name}, or $upper";
}
