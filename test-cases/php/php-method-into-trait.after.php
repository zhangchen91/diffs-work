<?php
trait Greets
{
    public function hello(): string
    {
        return 'hello';
    }

    public function greet(string $who): string
    {
        $text = $this->hello() . ', ' . $who;
        return ucfirst($text);
    }
}

class Person
{
    use Greets;

    public function name(): string
    {
        return $this->name;
    }
}
