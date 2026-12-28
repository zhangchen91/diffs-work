public class Parser
{
    public string Source { get; }

    public Parser(string source)
    {
        Source = source;
    }

    private static bool IsDigit(char c)
    {
        return c >= '0' && c <= '9';
    }

    public int ParseInt()
    {
        var n = 0;
        foreach (var c in Source)
            if (IsDigit(c)) n = n * 10 + (c - '0');
        return n;
    }
}
