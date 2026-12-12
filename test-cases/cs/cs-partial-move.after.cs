public partial class Widget
{
    public int Width { get; set; }

    public int Area(int height)
    {
        var a = Width * height;
        return a < 0 ? 0 : a;
    }

    public void Grow()
    {
        Width++;
    }
}

public partial class Widget
{
    public string Name { get; set; } = "";
}
