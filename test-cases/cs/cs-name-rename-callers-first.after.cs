public class Report
{
    public string Render(int[] values)
    {
        var header = BuildHeader(values.Length);
        return header + string.Join(",", values);
    }

    public string RenderEmpty()
    {
        return BuildHeader(0);
    }

    private static string BuildHeader(int count)
    {
        return $"{count} values: ";
    }
}
