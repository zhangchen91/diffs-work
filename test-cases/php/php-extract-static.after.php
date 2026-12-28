<?php
final class Paths
{
    public static function join(string ...$parts): string
    {
        $clean = [];
        foreach ($parts as $p) {
            $p = trim($p, '/');
            if ($p !== '') {
                $clean[] = $p;
            }
        }
        return '/' . implode('/', $clean);
    }
}
