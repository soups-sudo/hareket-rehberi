# Packs src/ and data/ into one offline file: dist/index.html
$ErrorActionPreference = 'Stop'
$utf8 = New-Object Text.UTF8Encoding($false)
function Read-Source($p) { [IO.File]::ReadAllText((Join-Path $PSScriptRoot $p), [Text.Encoding]::UTF8) }

foreach ($f in 'data\muscles.json', 'data\exercises.json', 'data\mobility.json', 'data\mistakes.json', 'data\moods.json') { $null = Read-Source $f | ConvertFrom-Json }

# "<" is escaped so that no text in the data can close the script tag.
$data = 'window.HR_DATA={muscles:' + (Read-Source 'data\muscles.json') + ',exercises:' + (Read-Source 'data\exercises.json') + ',bodies:{m:' + (Read-Source 'data\body-m.json') + ',f:' + (Read-Source 'data\body-f.json') + '}};'
# Warm-ups and stretches join the same list; "kind" tells them apart.
$data += "`nHR_DATA.exercises.exercises.push(..." + (Read-Source 'data\mobility.json') + '.exercises);HR_DATA.mistakes=' + (Read-Source 'data\mistakes.json') + ';HR_DATA.moods=' + (Read-Source 'data\moods.json') + ';'
$data = $data.Replace('<', '\u003c')
$js = (Read-Source 'src\mesh.js') + "`n" + (Read-Source 'src\pose.js') + "`n" + (Read-Source 'src\viewer.js') + "`n" + (Read-Source 'src\routine.js') + "`n" + (Read-Source 'src\sound.js') + "`n" + (Read-Source 'src\app.js')
$html = (Read-Source 'src\index.html').Replace('/*{{CSS}}*/', (Read-Source 'src\style.css')).Replace('/*{{DATA}}*/', $data).Replace('/*{{JS}}*/', $js)

$null = New-Item -ItemType Directory -Force (Join-Path $PSScriptRoot 'dist')
[IO.File]::WriteAllText((Join-Path $PSScriptRoot 'dist\index.html'), $html, $utf8)
'dist\index.html  {0:N1} MB' -f ($html.Length / 1MB)
