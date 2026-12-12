public class Person
{
    public string First { get; set; } = "";
    public string Last { get; set; } = "";

    public string FullName
    {
        get
        {
            var name = First + " " + Last;
            return name.Trim();
        }
    }

    public override string ToString()
    {
        return FullName;
    }

    public bool IsEmpty()
    {
        return First.Length == 0 && Last.Length == 0;
    }
}
