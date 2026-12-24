public class Calculator
{
    public int Big(int x, int y)
    {
        var a = x * y;
        var b = a - x;
        var c = b + y;
        if (c > 100)
            c = 100;
        return c;
    }

    public int Small(int x)
    {
        return x + 1;
    }
}
