public class Pricing
{
    private const decimal Rate = 0.2m;

    public decimal ComputeTotal(decimal net)
    {
        return net + net * Rate;
    }

    public decimal Twice(decimal net)
    {
        return ComputeTotal(net) * 2;
    }

    public decimal Single()
    {
        return ComputeTotal(10m);
    }
}
