<?php
function getuser(int $id): array
{
    return ['id' => $id];
}

function show(int $id): string
{
    $u = getuser($id);
    return json_encode(getuser($id + 1) + $u);
}
