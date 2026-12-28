<?php
class Order
{
    public function ship(): void
    {
        if (!$this->paid) {
            throw new \LogicException('Order is not paid');
        }
        $this->status = 'shipped';
        $this->shippedAt = time();
    }
}
