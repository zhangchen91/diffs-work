<?php
namespace App;

use Illuminate\Support\Str;
use App\Models\User;
use const App\Support\CURRENCY;
use function App\Support\format_money;

function label(User $u): string
{
    return Str::upper($u->name) . format_money(1, CURRENCY);
}
