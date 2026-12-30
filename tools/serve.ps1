# Local test server for dist/index.html (this computer only).
param([int]$Port = 8123)
$file = Join-Path (Split-Path -Parent $PSScriptRoot) 'dist\index.html'
$l = New-Object Net.HttpListener
$l.Prefixes.Add("http://localhost:$Port/")
$l.Start()
"http://localhost:$Port/"
while ($l.IsListening) {
    $c = $l.GetContext()
    try {
        if ($c.Request.Url.AbsolutePath -eq '/') {
            $b = [IO.File]::ReadAllBytes($file)
            $c.Response.ContentType = 'text/html; charset=utf-8'
            $c.Response.AddHeader('Cache-Control', 'no-store')
            $c.Response.OutputStream.Write($b, 0, $b.Length)
        } else { $c.Response.StatusCode = 404 }
        $c.Response.Close()
    } catch { }
}
