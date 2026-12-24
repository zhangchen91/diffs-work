public class Pricing
{
    private const decimal Rate = 0.2m;

    public decimal CalculateTotal(decimal net)
    {
        return net + net * Rate;
    }

    public decimal Twice(decimal net)
    {
        return CalculateTotal(net) * 2;
    }

    public decimal Single()
    {
        return CalculateTotal(12m);
    }
}
