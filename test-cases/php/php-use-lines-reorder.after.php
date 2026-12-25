<?php
namespace App;

use App\Models\User;
use function App\Support\format_money;
use const App\Support\CURRENCY;
use Illuminate\Support\Str;

function label(User $u): string
{
    return Str::upper($u->name) . format_money(1, CURRENCY);
}
