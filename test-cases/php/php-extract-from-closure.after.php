<?php
class Importer
{
    public function run(array $rows): array
    {
        return array_map(function (array $row) {
            return $this->normalise($row);
        }, $rows);
    }

    private function normalise(array $row): array
    {
        $name = trim($row['name']);
        $email = strtolower(trim($row['email']));
        $joined = new \DateTimeImmutable($row['joined']);
        return ['name' => $name, 'email' => $email, 'joined' => $joined];
    }
}
