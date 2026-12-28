public class Ledger
{
    private readonly List<decimal> _entries = new();

    public decimal Balance()
    {
        var total = 0m;
        foreach (var e in _entries)
            total += e;
        return total;
    }

    public void Post(decimal amount)
    {
        _entries.Add(amount);
    }
}
