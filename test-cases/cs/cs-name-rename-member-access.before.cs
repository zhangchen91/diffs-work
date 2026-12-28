public class Inventory
{
    private readonly Dictionary<string, int> _stock = new();

    public int CountOf(string sku) => _stock.TryGetValue(sku, out var n) ? n : 0;

    public bool InStock(string sku) => CountOf(sku) > 0;
}

public class Shelf
{
    private readonly Inventory _inventory = new();

    public string Label(string sku)
    {
        return $"{sku}: {_inventory.CountOf(sku)}";
    }
}
