namespace Shop;

public class Order
{
    private readonly List<int> _lines = new();

    public int Total()
    {
        var sum = 0;
        foreach (var line in _lines)
            sum += line;
        return sum;
    }

    public void Add(int amount)
    {
        _lines.Add(amount);
    }

    public void Clear()
    {
        _lines.Clear();
    }
}
