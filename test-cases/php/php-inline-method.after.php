<?php
class Order
{
    public function ship(): void
    {
        $this->assertPaid();
        $this->status = 'shipped';
        $this->shippedAt = time();
    }

    private function assertPaid(): void
    {
        if (!$this->paid) {
            throw new \LogicException('Order is not paid');
        }
    }
}
