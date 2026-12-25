public static class Fmt
{
    public static string Format(int value)
    {
        var s = value.ToString();
        return s.PadLeft(8);
    }

    public static string Format(double value)
    {
        var s = value.ToString("F2");
        return s.PadLeft(8);
    }

    public static string Format(string value)
    {
        var s = value.Trim();
        return s.PadLeft(8);
    }
}
