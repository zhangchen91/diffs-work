<?php
class Calc
{
    public function one($a)
    {
        $b1 = $a * 1;
        $c1 = $b1 + 1;
        return $c1 - 1;
    }

    public function two($a)
    {
        $b2 = $a * 2;
        $c2 = $b2 + 2;
        return $c2 - 1;
    }

    public function three($a)
    {
        $alphaValue = $a * 7 + 10;
        $betaValueTwo = $a * 7 + 12;
        $gammaValueThree = $a * 7 + 15;
        $deltaValueFour = $a * 7 + 14;
        $b3 = $a * 3;
        $c3 = $b3 + 3;
        return $c3 - 1;
    }
}
