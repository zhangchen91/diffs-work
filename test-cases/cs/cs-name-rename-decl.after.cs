public class Checkout
{
    private decimal _rate = 0.2m;

    public decimal CalculateTotal(decimal net)
    {
        return net + net * _rate;
    }

    public string Summary(decimal net)
    {
        var total = CalculateTotal(net);
        return $"Total: {total}";
    }

    public bool OverLimit(decimal net, decimal limit)
    {
        return CalculateTotal(net) > limit;
    }
}
