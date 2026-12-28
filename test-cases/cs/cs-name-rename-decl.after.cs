public class Checkout
{
    private decimal _rate = 0.2m;

    public decimal ComputeTotal(decimal net)
    {
        return net + net * _rate;
    }

    public string Summary(decimal net)
    {
        var total = ComputeTotal(net);
        return $"Total: {total}";
    }

    public bool OverLimit(decimal net, decimal limit)
    {
        return ComputeTotal(net) > limit;
    }
}
