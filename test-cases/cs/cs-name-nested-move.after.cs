namespace Shop
{
    public class Outer
    {
        public int Id { get; set; }

        public class Inner
        {
            public string Describe(int count)
            {
                var label = count == 1 ? "item" : "items";
                return $"{count} {label}";
            }

            public int Weight { get; set; }

            public int Double(int x)
            {
                return x * 2;
            }
        }
    }
}
