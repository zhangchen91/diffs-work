<?php
function getUser(int $id): array
{
    return ['id' => $id];
}

function show(int $id): string
{
    $u = getUser($id);
    return json_encode(getUser($id + 1) + $u);
}
