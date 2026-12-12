public class Client
{
    private readonly HttpClient _http = new();

    public void Reset()
    {
        _http.CancelPendingRequests();
    }

    /// <summary>
    /// Fetches the body of <paramref name="url"/>.
    /// </summary>
    /// <param name="url">The address.</param>
    [Obsolete("Use FetchAsync")]
    [MethodImpl(MethodImplOptions.NoInlining)]
    public string Fetch(string url)
    {
        return _http.GetStringAsync(url).Result;
    }

    public int Timeout { get; set; } = 30;
}
