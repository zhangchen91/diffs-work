public class Queue2
{
    #region Internals

    private readonly List<int> _items = new();

    private int Peek()
    {
        if (_items.Count == 0)
            throw new InvalidOperationException();
        return _items[0];
    }

    #endregion

    public int Take()
    {
        var x = Peek();
        _items.RemoveAt(0);
        return x;
    }
}
