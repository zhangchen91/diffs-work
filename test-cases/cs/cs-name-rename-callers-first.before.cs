public class Report
{
    public string Render(int[] values)
    {
        var header = FormatHeader(values.Length);
        return header + string.Join(",", values);
    }

    public string RenderEmpty()
    {
        return FormatHeader(0);
    }

    private static string FormatHeader(int count)
    {
        return $"{count} values: ";
    }
}
