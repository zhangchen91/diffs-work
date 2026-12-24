<?php
class Sql
{
        public function query(): string
        {
            $limit = 10;
            $sql = <<<'SQL'
            SELECT *
            FROM users
            SQL;
            return $sql . " LIMIT $limit";
        }
}
