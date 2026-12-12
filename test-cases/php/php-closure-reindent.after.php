<?php
class Report
{
    public function totals(array $rows): array
    {
        return array_map(function ($row) {
            $net = $row['amount'] - $row['discount'];
            return $net * 1.2;
        }, $rows);
    }
}
