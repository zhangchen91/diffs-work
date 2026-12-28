<?php
class Importer
{
    public function run(array $rows): array
    {
        return array_map(function (array $row) {
            $name = trim($row['name']);
            $email = strtolower(trim($row['email']));
            $joined = new \DateTimeImmutable($row['joined']);
            return ['name' => $name, 'email' => $email, 'joined' => $joined];
        }, $rows);
    }
}
