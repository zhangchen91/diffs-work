<?php
class Gate
{
    public function allows($user, $ability)
    {
        if ($user === null) {
            return false;
        }
        return in_array($ability, $user->abilities, true);
    }
}
