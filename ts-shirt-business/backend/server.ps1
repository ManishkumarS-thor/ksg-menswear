param(
  [int]$Port = 8765
)

$ErrorActionPreference = "Stop"

$BackendDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = Split-Path -Parent $BackendDir
$RootFull = [System.IO.Path]::GetFullPath($ProjectRoot)
if (-not $RootFull.EndsWith([System.IO.Path]::DirectorySeparatorChar)) {
  $RootFull += [System.IO.Path]::DirectorySeparatorChar
}

$DataDir = Join-Path $BackendDir "data"
$UploadsDir = Join-Path $BackendDir "uploads"
if (-not (Test-Path -LiteralPath $DataDir)) { New-Item -ItemType Directory -Path $DataDir | Out-Null }
if (-not (Test-Path -LiteralPath $UploadsDir)) { New-Item -ItemType Directory -Path $UploadsDir | Out-Null }

$ProductsFile = Join-Path $DataDir "products.json"
$ReviewsFile  = Join-Path $DataDir "reviews.json"
$AccountsFile = Join-Path $DataDir "accounts.json"
$OrdersFile   = Join-Path $DataDir "orders.json"
$QuotesFile   = Join-Path $DataDir "quotes.json"
$SessionsFile = Join-Path $DataDir "sessions.json"

$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

foreach ($f in @($ReviewsFile, $AccountsFile, $OrdersFile, $QuotesFile)) {
  if (-not (Test-Path -LiteralPath $f)) {
    [System.IO.File]::WriteAllText($f, "[]", $Utf8NoBom)
  }
}
if (-not (Test-Path -LiteralPath $SessionsFile)) {
  [System.IO.File]::WriteAllText($SessionsFile, '{"tokens":[],"otps":[]}', $Utf8NoBom)
}

$MimeTypes = @{
  ".html" = "text/html; charset=utf-8"
  ".css"  = "text/css; charset=utf-8"
  ".js"   = "application/javascript; charset=utf-8"
  ".json" = "application/json; charset=utf-8"
  ".jpg"  = "image/jpeg"
  ".jpeg" = "image/jpeg"
  ".png"  = "image/png"
  ".gif"  = "image/gif"
  ".svg"  = "image/svg+xml"
  ".webp" = "image/webp"
  ".ico"  = "image/x-icon"
}

function Read-JsonArray($Path) {
  $list = New-Object System.Collections.ArrayList
  if (-not (Test-Path -LiteralPath $Path)) { return ,$list }
  $raw = [System.IO.File]::ReadAllText($Path, $Utf8NoBom)
  if ([string]::IsNullOrWhiteSpace($raw)) { return ,$list }
  $parsed = $raw | ConvertFrom-Json
  if ($null -ne $parsed) {
    foreach ($item in @($parsed)) { [void]$list.Add($item) }
  }
  return ,$list
}

function Write-JsonArray($Path, $Items) {
  $arr = @($Items)
  if ($arr.Count -eq 0) {
    [System.IO.File]::WriteAllText($Path, "[]", $Utf8NoBom)
    return
  }
  $json = ConvertTo-Json -InputObject $arr -Depth 10
  if ($arr.Count -eq 1 -and -not $json.TrimStart().StartsWith("[")) {
    $json = "[$json]"
  }
  [System.IO.File]::WriteAllText($Path, $json, $Utf8NoBom)
}

function Read-Sessions() {
  if (-not (Test-Path -LiteralPath $SessionsFile)) {
    return [PSCustomObject]@{ tokens = @(); otps = @() }
  }
  $raw = [System.IO.File]::ReadAllText($SessionsFile, $Utf8NoBom)
  if ([string]::IsNullOrWhiteSpace($raw)) {
    return [PSCustomObject]@{ tokens = @(); otps = @() }
  }
  $obj = $raw | ConvertFrom-Json
  return [PSCustomObject]@{
    tokens = if ($null -eq $obj.tokens) { @() } else { @($obj.tokens) }
    otps   = if ($null -eq $obj.otps) { @() } else { @($obj.otps) }
  }
}

function Write-Sessions($Sessions) {
  $payload = [PSCustomObject]@{
    tokens = @($Sessions.tokens)
    otps   = @($Sessions.otps)
  }
  $json = ConvertTo-Json -InputObject $payload -Depth 10
  [System.IO.File]::WriteAllText($SessionsFile, $json, $Utf8NoBom)
}

function Send-JsonResponse($Response, [int]$StatusCode, $Payload) {
  $Response.StatusCode = $StatusCode
  $Response.ContentType = "application/json; charset=utf-8"
  $Response.Headers.Add("Access-Control-Allow-Origin", "*")
  $Response.Headers.Add("Access-Control-Allow-Headers", "Content-Type, Authorization")
  $Response.Headers.Add("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
  $json = if ($null -eq $Payload) {
    "null"
  } elseif ($Payload -is [System.Collections.IList]) {
    $arr = @($Payload)
    if ($arr.Count -eq 0) { "[]" }
    else {
      $s = ConvertTo-Json -InputObject $arr -Depth 10
      if ($arr.Count -eq 1 -and -not $s.TrimStart().StartsWith("[")) { "[$s]" } else { $s }
    }
  } else {
    $s = ConvertTo-Json -InputObject $Payload -Depth 10
    if ([string]::IsNullOrEmpty($s)) { "{}" } else { $s }
  }
  $bytes = $Utf8NoBom.GetBytes($json)
  $Response.ContentLength64 = $bytes.Length
  $Response.OutputStream.Write($bytes, 0, $bytes.Length)
}

function Read-RequestJson($Request) {
  $reader = New-Object System.IO.StreamReader($Request.InputStream, $Utf8NoBom)
  $body = $reader.ReadToEnd()
  if ([string]::IsNullOrWhiteSpace($body)) { return $null }
  return ($body | ConvertFrom-Json)
}

function New-RandomHex([int]$NumBytes) {
  $rng = New-Object System.Security.Cryptography.RNGCryptoServiceProvider
  $buf = New-Object byte[] $NumBytes
  $rng.GetBytes($buf)
  $rng.Dispose()
  return ([System.BitConverter]::ToString($buf) -replace "-", "").ToLowerInvariant()
}

function New-PasswordHash([string]$Password) {
  $saltBytes = New-Object byte[] 16
  $rng = New-Object System.Security.Cryptography.RNGCryptoServiceProvider
  $rng.GetBytes($saltBytes)
  $rng.Dispose()
  $pbkdf2 = New-Object System.Security.Cryptography.Rfc2898DeriveBytes($Password, $saltBytes, 10000)
  $hashBytes = $pbkdf2.GetBytes(32)
  $pbkdf2.Dispose()
  return @{
    salt = [Convert]::ToBase64String($saltBytes)
    hash = [Convert]::ToBase64String($hashBytes)
  }
}

function Test-Password([string]$Password, [string]$SaltB64, [string]$ExpectedHashB64) {
  $saltBytes = [Convert]::FromBase64String($SaltB64)
  $expectedBytes = [Convert]::FromBase64String($ExpectedHashB64)
  $pbkdf2 = New-Object System.Security.Cryptography.Rfc2898DeriveBytes($Password, $saltBytes, 10000)
  $actualBytes = $pbkdf2.GetBytes(32)
  $pbkdf2.Dispose()
  if ($actualBytes.Length -ne $expectedBytes.Length) { return $false }
  $diff = 0
  for ($i = 0; $i -lt $actualBytes.Length; $i++) {
    $diff = $diff -bor ($actualBytes[$i] -bxor $expectedBytes[$i])
  }
  return ($diff -eq 0)
}

function To-SafeUser($Account) {
  return [PSCustomObject]@{
    name      = $Account.name
    username  = $Account.username
    email     = $Account.email
    address   = $Account.address
    city      = $Account.city
    state     = $Account.state
    role      = if ($Account.role) { $Account.role } else { "customer" }
    createdAt = $Account.createdAt
  }
}

function Ensure-AdminSeeded() {
  $accounts = Read-JsonArray $AccountsFile
  $existing = $accounts | Where-Object { $_.username -eq "kannan" } | Select-Object -First 1
  if ($null -eq $existing) {
    $hashed = New-PasswordHash "Kannan@2026"
    $adminAcc = [PSCustomObject]@{
      name         = "Kannan (Admin)"
      username     = "kannan"
      email        = "kannan@ksgmenswear.com"
      address      = "KSG Menswear HQ"
      city         = "Chennai"
      state        = "TN"
      role         = "admin"
      passwordSalt = $hashed.salt
      passwordHash = $hashed.hash
      createdAt    = [DateTime]::UtcNow.ToString("o")
    }
    [void]$accounts.Add($adminAcc)
    Write-JsonArray $AccountsFile $accounts
  }
}
Ensure-AdminSeeded

function Get-BearerToken($Request) {
  $auth = $Request.Headers["Authorization"]
  if ([string]::IsNullOrWhiteSpace($auth)) { return $null }
  if ($auth -match '^Bearer\s+(.+)$') { return $Matches[1].Trim() }
  return $null
}

function Get-AuthenticatedAccount($Request) {
  $token = Get-BearerToken $Request
  if ([string]::IsNullOrWhiteSpace($token)) { return $null }
  $sessions = Read-Sessions
  $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  $entry = $sessions.tokens | Where-Object { $_.token -eq $token -and $_.expiresAt -gt $now } | Select-Object -First 1
  if ($null -eq $entry) { return $null }
  $accounts = Read-JsonArray $AccountsFile
  return ($accounts | Where-Object { $_.username -eq $entry.username } | Select-Object -First 1)
}

function Issue-SessionToken([string]$Username) {
  $sessions = Read-Sessions
  $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  $active = @($sessions.tokens | Where-Object { $_.expiresAt -gt $now })
  $token = New-RandomHex 24
  $entry = [PSCustomObject]@{
    token     = $token
    username  = $Username
    expiresAt = $now + (7 * 24 * 60 * 60 * 1000)
  }
  $sessions.tokens = @($active) + @($entry)
  Write-Sessions $sessions
  return $token
}

function Save-DataUrlImage([string]$DataUrl, [string]$Prefix) {
  if ([string]::IsNullOrWhiteSpace($DataUrl)) { return $null }
  if ($DataUrl -notmatch '^data:image/([a-zA-Z0-9.+-]+);base64,(.+)$') { return $null }
  $subType = $Matches[1].ToLowerInvariant()
  $b64 = $Matches[2]
  $ext = switch ($subType) {
    "jpeg"    { "jpg" }
    "svg+xml" { "svg" }
    "png"     { "png" }
    "webp"    { "webp" }
    default   { "png" }
  }
  $fileName = "$Prefix.$ext"
  $targetPath = Join-Path $UploadsDir $fileName
  $bytes = [Convert]::FromBase64String($b64)
  [System.IO.File]::WriteAllBytes($targetPath, $bytes)
  return "backend/uploads/$fileName"
}

function Get-CustomBulkUnitInr($Product, [string]$Mode, [int]$Qty) {
  $baseUnit = if ($Mode -eq "customized" -and -not $Product.plainOnly) { [double]$Product.customInr } else { [double]$Product.plainInr }
  $discount = 0.0
  $tierLabel = if ($Qty -eq 1) { "Single Piece Rate" } else { "Standard Rate" }
  if ($Qty -ge 250) {
    $discount = 0.15
    $tierLabel = "15% Bulk Tier (250+ pcs)"
  } elseif ($Qty -ge 100) {
    $discount = 0.10
    $tierLabel = "10% Bulk Tier (100+ pcs)"
  } elseif ($Qty -ge 25) {
    $discount = 0.05
    $tierLabel = "5% Bulk Tier (25+ pcs)"
  }
  $unitInr = [int][Math]::Round($baseUnit * (1.0 - $discount))
  return @{ unitInr = $unitInr; tierLabel = $tierLabel }
}

function Handle-ApiRequest($Context) {
  $Request = $Context.Request
  $Response = $Context.Response
  $Path = $Request.Url.AbsolutePath.TrimEnd('/')
  if ([string]::IsNullOrEmpty($Path)) { $Path = "/" }
  $Method = $Request.HttpMethod.ToUpperInvariant()

  if ($Method -eq "OPTIONS") {
    $Response.StatusCode = 204
    $Response.Headers.Add("Access-Control-Allow-Origin", "*")
    $Response.Headers.Add("Access-Control-Allow-Headers", "Content-Type, Authorization")
    $Response.Headers.Add("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
    return
  }

  # GET /api/health
  if ($Method -eq "GET" -and $Path -eq "/api/health") {
    Send-JsonResponse $Response 200 ([PSCustomObject]@{
      ok        = $true
      service   = "ksg-menswear-backend"
      timestamp = [DateTime]::UtcNow.ToString("o")
    })
    return
  }

  # GET /api/products
  if ($Method -eq "GET" -and $Path -eq "/api/products") {
    $products = Read-JsonArray $ProductsFile
    Send-JsonResponse $Response 200 $products
    return
  }

  # GET /api/reviews
  if ($Method -eq "GET" -and $Path -eq "/api/reviews") {
    $reviews = Read-JsonArray $ReviewsFile
    Send-JsonResponse $Response 200 $reviews
    return
  }

  # POST /api/reviews
  if ($Method -eq "POST" -and $Path -eq "/api/reviews") {
    $body = Read-RequestJson $Request
    if ($null -eq $body) {
      Send-JsonResponse $Response 400 ([PSCustomObject]@{ error = "Request body required." })
      return
    }
    $name = ([string]$body.name).Trim()
    $product = ([string]$body.product).Trim()
    $comment = ([string]$body.comment).Trim()
    $rating = [int]$body.rating
    if ([string]::IsNullOrWhiteSpace($name) -or [string]::IsNullOrWhiteSpace($comment) -or $rating -lt 1 -or $rating -gt 5) {
      Send-JsonResponse $Response 400 ([PSCustomObject]@{ error = "Name, valid rating (1-5), and comment are required." })
      return
    }
    $dateStr = [DateTime]::Now.ToString("d MMM yyyy", [System.Globalization.CultureInfo]::InvariantCulture)
    $review = [PSCustomObject]@{
      id        = "rev-" + (New-RandomHex 6)
      name      = $name
      rating    = $rating
      product   = $product
      comment   = $comment
      date      = $dateStr
      createdAt = [DateTime]::UtcNow.ToString("o")
    }
    $reviews = Read-JsonArray $ReviewsFile
    $reviews.Insert(0, $review)
    Write-JsonArray $ReviewsFile $reviews
    Send-JsonResponse $Response 201 ([PSCustomObject]@{ review = $review; reviews = @($reviews) })
    return
  }

  # POST /api/auth/register
  if ($Method -eq "POST" -and $Path -eq "/api/auth/register") {
    $body = Read-RequestJson $Request
    if ($null -eq $body) {
      Send-JsonResponse $Response 400 ([PSCustomObject]@{ error = "Registration data required." })
      return
    }
    $name     = ([string]$body.name).Trim()
    $username = ([string]$body.username).Trim().ToLowerInvariant()
    $email    = ([string]$body.email).Trim().ToLowerInvariant()
    $address  = ([string]$body.address).Trim()
    $city     = ([string]$body.city).Trim()
    $accState = if (([string]$body.state).Trim().ToUpperInvariant() -eq "OTHER") { "OTHER" } else { "TN" }
    $password = [string]$body.password

    if ([string]::IsNullOrWhiteSpace($name) -or [string]::IsNullOrWhiteSpace($username) -or [string]::IsNullOrWhiteSpace($email) -or $password.Length -lt 6) {
      Send-JsonResponse $Response 400 ([PSCustomObject]@{ error = "Valid name, username, email, and password (min 6 chars) are required." })
      return
    }

    $accounts = Read-JsonArray $AccountsFile
    if ($accounts | Where-Object { $_.username -eq $username } | Select-Object -First 1) {
      Send-JsonResponse $Response 409 ([PSCustomObject]@{ error = "Username already exists. Please choose another." })
      return
    }
    if ($accounts | Where-Object { $_.email -eq $email } | Select-Object -First 1) {
      Send-JsonResponse $Response 409 ([PSCustomObject]@{ error = "An account with this email already exists." })
      return
    }

    $hashed = New-PasswordHash $password
    $account = [PSCustomObject]@{
      name         = $name
      username     = $username
      email        = $email
      address      = $address
      city         = $city
      state        = $accState
      role         = "customer"
      passwordSalt = $hashed.salt
      passwordHash = $hashed.hash
      createdAt    = [DateTime]::UtcNow.ToString("o")
    }
    [void]$accounts.Add($account)
    Write-JsonArray $AccountsFile $accounts
    $token = Issue-SessionToken $username
    Send-JsonResponse $Response 201 ([PSCustomObject]@{ user = (To-SafeUser $account); token = $token })
    return
  }

  # POST /api/auth/login
  if ($Method -eq "POST" -and $Path -eq "/api/auth/login") {
    $body = Read-RequestJson $Request
    if ($null -eq $body) {
      Send-JsonResponse $Response 400 ([PSCustomObject]@{ error = "Login credentials required." })
      return
    }
    $idVal = ([string]$body.identifier).Trim().ToLowerInvariant()
    $pw = [string]$body.password
    $accounts = Read-JsonArray $AccountsFile
    $acc = $accounts | Where-Object { $_.username -eq $idVal -or $_.email -eq $idVal } | Select-Object -First 1
    if ($null -eq $acc -or -not (Test-Password $pw $acc.passwordSalt $acc.passwordHash)) {
      Send-JsonResponse $Response 401 ([PSCustomObject]@{ error = "Invalid username/email or password." })
      return
    }
    $token = Issue-SessionToken $acc.username
    Send-JsonResponse $Response 200 ([PSCustomObject]@{ user = (To-SafeUser $acc); token = $token })
    return
  }

  # GET /api/auth/me
  if ($Method -eq "GET" -and $Path -eq "/api/auth/me") {
    $acc = Get-AuthenticatedAccount $Request
    if ($null -eq $acc) {
      Send-JsonResponse $Response 401 ([PSCustomObject]@{ error = "Not signed in." })
      return
    }
    Send-JsonResponse $Response 200 ([PSCustomObject]@{ user = (To-SafeUser $acc) })
    return
  }

  # POST /api/auth/logout
  if ($Method -eq "POST" -and $Path -eq "/api/auth/logout") {
    $token = Get-BearerToken $Request
    if (-not [string]::IsNullOrWhiteSpace($token)) {
      $sessions = Read-Sessions
      $sessions.tokens = @($sessions.tokens | Where-Object { $_.token -ne $token })
      Write-Sessions $sessions
    }
    Send-JsonResponse $Response 200 ([PSCustomObject]@{ ok = $true })
    return
  }

  # PUT /api/auth/profile
  if ($Method -eq "PUT" -and $Path -eq "/api/auth/profile") {
    $authAcc = Get-AuthenticatedAccount $Request
    if ($null -eq $authAcc) {
      Send-JsonResponse $Response 401 ([PSCustomObject]@{ error = "Authentication required." })
      return
    }
    $body = Read-RequestJson $Request
    $newEmail   = ([string]$body.email).Trim().ToLowerInvariant()
    $newAddress = ([string]$body.address).Trim()
    $newCity    = ([string]$body.city).Trim()
    $newState   = if (([string]$body.state).Trim().ToUpperInvariant() -eq "OTHER") { "OTHER" } else { "TN" }

    $accounts = Read-JsonArray $AccountsFile
    $conflict = $accounts | Where-Object { $_.email -eq $newEmail -and $_.username -ne $authAcc.username } | Select-Object -First 1
    if ($null -ne $conflict) {
      Send-JsonResponse $Response 409 ([PSCustomObject]@{ error = "That email is already used by another account." })
      return
    }

    $updated = $null
    foreach ($a in $accounts) {
      if ($a.username -eq $authAcc.username) {
        $a.email   = $newEmail
        $a.address = $newAddress
        $a.city    = $newCity
        $a.state   = $newState
        $updated   = $a
        break
      }
    }
    Write-JsonArray $AccountsFile $accounts
    Send-JsonResponse $Response 200 ([PSCustomObject]@{ user = (To-SafeUser $updated) })
    return
  }

  # POST /api/auth/forgot-password
  if ($Method -eq "POST" -and $Path -eq "/api/auth/forgot-password") {
    $body = Read-RequestJson $Request
    $email = ([string]$body.email).Trim().ToLowerInvariant()
    $accounts = Read-JsonArray $AccountsFile
    $acc = $accounts | Where-Object { $_.email -eq $email -and $_.role -ne "admin" } | Select-Object -First 1
    if ($null -eq $acc) {
      Send-JsonResponse $Response 404 ([PSCustomObject]@{ error = "No account found with that email address. Please create an account first." })
      return
    }

    $rng = New-Object System.Random
    $code = [string]$rng.Next(100000, 999999)
    $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $sessions = Read-Sessions
    $otps = @($sessions.otps | Where-Object { $_.email -ne $email -and $_.expiresAt -gt $now })
    $otps += [PSCustomObject]@{
      email     = $email
      code      = $code
      expiresAt = $now + (10 * 60 * 1000)
    }
    $sessions.otps = $otps
    Write-Sessions $sessions

    Send-JsonResponse $Response 200 ([PSCustomObject]@{
      ok           = $true
      message      = "OTP generated and stored on server."
      simulatedOtp = $code
    })
    return
  }

  # POST /api/auth/reset-password
  if ($Method -eq "POST" -and $Path -eq "/api/auth/reset-password") {
    $body = Read-RequestJson $Request
    $email = ([string]$body.email).Trim().ToLowerInvariant()
    $code  = ([string]$body.code).Trim()
    $newPw = [string]$body.newPassword
    if ($newPw.Length -lt 6) {
      Send-JsonResponse $Response 400 ([PSCustomObject]@{ error = "Password must be at least 6 characters." })
      return
    }

    $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $sessions = Read-Sessions
    $otpEntry = $sessions.otps | Where-Object { $_.email -eq $email } | Select-Object -First 1
    if ($null -eq $otpEntry -or $now -gt $otpEntry.expiresAt) {
      Send-JsonResponse $Response 400 ([PSCustomObject]@{ error = "OTP expired. Please request a new OTP." })
      return
    }
    if ($otpEntry.code -ne $code) {
      Send-JsonResponse $Response 400 ([PSCustomObject]@{ error = "Incorrect OTP. Please check your email OTP and try again." })
      return
    }

    $hashed = New-PasswordHash $newPw
    $accounts = Read-JsonArray $AccountsFile
    foreach ($a in $accounts) {
      if ($a.email -eq $email) {
        $a.passwordSalt = $hashed.salt
        $a.passwordHash = $hashed.hash
        break
      }
    }
    Write-JsonArray $AccountsFile $accounts
    $sessions.otps = @($sessions.otps | Where-Object { $_.email -ne $email })
    Write-Sessions $sessions

    Send-JsonResponse $Response 200 ([PSCustomObject]@{ ok = $true })
    return
  }

  # POST /api/orders
  if ($Method -eq "POST" -and $Path -eq "/api/orders") {
    $body = Read-RequestJson $Request
    if ($null -eq $body -or $null -eq $body.items -or @($body.items).Count -eq 0) {
      Send-JsonResponse $Response 400 ([PSCustomObject]@{ error = "Order must contain at least one item." })
      return
    }

    $name       = ([string]$body.name).Trim()
    $email      = ([string]$body.email).Trim().ToLowerInvariant()
    $address    = ([string]$body.address).Trim()
    $city       = ([string]$body.city).Trim()
    $shipRegion = if (([string]$body.shipRegion).Trim().ToUpperInvariant() -eq "OTHER") { "OTHER" } else { "TN" }
    $promoRaw   = ([string]$body.promoCode).Trim().ToUpperInvariant()

    if ([string]::IsNullOrWhiteSpace($name) -or [string]::IsNullOrWhiteSpace($email) -or [string]::IsNullOrWhiteSpace($address) -or [string]::IsNullOrWhiteSpace($city)) {
      Send-JsonResponse $Response 400 ([PSCustomObject]@{ error = "Customer name, email, address, and city are required." })
      return
    }

    $products = Read-JsonArray $ProductsFile
    $rng = New-Object System.Random
    $orderNumber = "KSG-" + [string]$rng.Next(100000, 999999)

    $verifiedItems = New-Object System.Collections.ArrayList
    $subtotalInr = 0

    $itemIdx = 0
    foreach ($item in @($body.items)) {
      $itemIdx++
      $prod = $products | Where-Object { $_.id -eq $item.id } | Select-Object -First 1
      if ($null -eq $prod) {
        Send-JsonResponse $Response 400 ([PSCustomObject]@{ error = "Unknown product ID: $($item.id)" })
        return
      }
      $qty = [Math]::Max(1, [int]$item.qty)
      $isCustomStudio = ($null -ne $item.customStudio)
      $unitInr = 0
      $frontUploadPath = $null
      $backUploadPath  = $null

      if ($isCustomStudio) {
        $csMode = [string]$item.customStudio.mode
        $calc = Get-CustomBulkUnitInr $prod $csMode $qty
        $unitInr = $calc.unitInr
        if (-not [string]::IsNullOrWhiteSpace($item.customStudio.frontArtDataUrl)) {
          $frontUploadPath = Save-DataUrlImage $item.customStudio.frontArtDataUrl "$orderNumber-item$itemIdx-front"
        }
        if (-not [string]::IsNullOrWhiteSpace($item.customStudio.backArtDataUrl)) {
          $backUploadPath = Save-DataUrlImage $item.customStudio.backArtDataUrl "$orderNumber-item$itemIdx-back"
        }
      } else {
        $mode = if (([string]$item.mode) -eq "custom" -and -not $prod.plainOnly) { "custom" } else { "plain" }
        $unitInr = if ($mode -eq "custom") { [int]$prod.customInr } else { [int]$prod.plainInr }
      }

      $lineTotal = $unitInr * $qty
      $subtotalInr += $lineTotal

      [void]$verifiedItems.Add([PSCustomObject]@{
        id              = $prod.id
        title           = if ([string]::IsNullOrWhiteSpace($item.title)) { $prod.title } else { [string]$item.title }
        colorName       = [string]$item.colorName
        size            = [string]$item.size
        qty             = $qty
        unitInr         = $unitInr
        lineTotalInr    = $lineTotal
        customMeta      = [string]$item.customMeta
        frontArtworkUrl = $frontUploadPath
        backArtworkUrl  = $backUploadPath
      })
    }

    $discountInr = 0
    $shippingInr = if ($subtotalInr -eq 0) { 0 } elseif ($shipRegion -eq "TN") { 70 } else { 200 }
    $shippingLabel = if ($shipRegion -eq "TN") { "Tamil Nadu" } else { "Outside Tamil Nadu" }
    $totalInr = $subtotalInr + $shippingInr

    $authAcc = Get-AuthenticatedAccount $Request
    $order = [PSCustomObject]@{
      orderNumber   = $orderNumber
      username      = if ($null -ne $authAcc) { $authAcc.username } else { $null }
      customer      = [PSCustomObject]@{
        name    = $name
        email   = $email
        address = $address
        city    = $city
        region  = $shipRegion
      }
      items         = @($verifiedItems)
      promoCode     = ""
      subtotalInr   = $subtotalInr
      discountInr   = $discountInr
      shippingInr   = $shippingInr
      shippingLabel = $shippingLabel
      totalInr      = $totalInr
      status        = "confirmed"
      createdAt     = [DateTime]::UtcNow.ToString("o")
    }

    $orders = Read-JsonArray $OrdersFile
    $orders.Insert(0, $order)
    Write-JsonArray $OrdersFile $orders

    Send-JsonResponse $Response 201 ([PSCustomObject]@{ order = $order })
    return
  }

  # GET /api/orders
  if ($Method -eq "GET" -and $Path -eq "/api/orders") {
    $orders = Read-JsonArray $OrdersFile
    $authAcc = Get-AuthenticatedAccount $Request
    if ($null -ne $authAcc) {
      $mine = @($orders | Where-Object { $_.username -eq $authAcc.username -or $_.customer.email -eq $authAcc.email })
      Send-JsonResponse $Response 200 $mine
      return
    }
    $qOrder = $Request.QueryString["orderNumber"]
    $qEmail = $Request.QueryString["email"]
    if (-not [string]::IsNullOrWhiteSpace($qOrder) -and -not [string]::IsNullOrWhiteSpace($qEmail)) {
      $match = @($orders | Where-Object { $_.orderNumber -eq $qOrder.Trim() -and $_.customer.email -eq $qEmail.Trim().ToLowerInvariant() })
      Send-JsonResponse $Response 200 $match
      return
    }
    Send-JsonResponse $Response 401 ([PSCustomObject]@{ error = "Sign in or provide orderNumber and email to view orders." })
    return
  }

  # GET /api/admin/orders (admin only: kannan@ksgmenswear.com)
  if ($Method -eq "GET" -and $Path -eq "/api/admin/orders") {
    $authAcc = Get-AuthenticatedAccount $Request
    if ($null -eq $authAcc -or $authAcc.role -ne "admin" -or $authAcc.email -ne "kannan@ksgmenswear.com") {
      Send-JsonResponse $Response 403 ([PSCustomObject]@{ error = "Access denied: Only kannan@ksgmenswear.com can access admin data." })
      return
    }
    $orders = Read-JsonArray $OrdersFile
    $quotes = Read-JsonArray $QuotesFile
    Send-JsonResponse $Response 200 ([PSCustomObject]@{
      orders = @($orders)
      quotes = @($quotes)
    })
    return
  }

  # PUT /api/admin/orders/status (admin only: kannan@ksgmenswear.com)
  if ($Method -eq "PUT" -and $Path -eq "/api/admin/orders/status") {
    $authAcc = Get-AuthenticatedAccount $Request
    if ($null -eq $authAcc -or $authAcc.role -ne "admin" -or $authAcc.email -ne "kannan@ksgmenswear.com") {
      Send-JsonResponse $Response 403 ([PSCustomObject]@{ error = "Access denied: Only kannan@ksgmenswear.com can access admin data." })
      return
    }
    $body = Read-RequestJson $Request
    $orderNum = ([string]$body.orderNumber).Trim()
    $newStatus = ([string]$body.status).Trim().ToLowerInvariant()
    if ($newStatus -notin @("confirmed", "processing", "shipped", "delivered")) {
      Send-JsonResponse $Response 400 ([PSCustomObject]@{ error = "Invalid status." })
      return
    }
    $orders = Read-JsonArray $OrdersFile
    $found = $false
    foreach ($o in $orders) {
      if ($o.orderNumber -eq $orderNum) {
        $o.status = $newStatus
        $found = $true
        break
      }
    }
    if (-not $found) {
      Send-JsonResponse $Response 404 ([PSCustomObject]@{ error = "Order not found." })
      return
    }
    Write-JsonArray $OrdersFile $orders
    Send-JsonResponse $Response 200 ([PSCustomObject]@{ ok = $true; orderNumber = $orderNum; status = $newStatus })
    return
  }

  # POST /api/quotes
  if ($Method -eq "POST" -and $Path -eq "/api/quotes") {
    $body = Read-RequestJson $Request
    if ($null -eq $body) {
      Send-JsonResponse $Response 400 ([PSCustomObject]@{ error = "Quote details required." })
      return
    }
    $email = ([string]$body.email).Trim().ToLowerInvariant()
    $productId = [string]$body.productId
    $mode = [string]$body.mode
    $qty = [Math]::Max(1, [int]$body.qty)
    $sidesLabel = [string]$body.sidesLabel

    if ([string]::IsNullOrWhiteSpace($email)) {
      Send-JsonResponse $Response 400 ([PSCustomObject]@{ error = "Email is required for a bulk quote." })
      return
    }

    $products = Read-JsonArray $ProductsFile
    $prod = $products | Where-Object { $_.id -eq $productId } | Select-Object -First 1
    if ($null -eq $prod) {
      Send-JsonResponse $Response 400 ([PSCustomObject]@{ error = "Unknown product." })
      return
    }

    $calc = Get-CustomBulkUnitInr $prod $mode $qty
    $totalInr = $calc.unitInr * $qty
    $quote = [PSCustomObject]@{
      quoteId      = "QUO-" + (New-RandomHex 4).ToUpperInvariant()
      email        = $email
      productId    = $prod.id
      productTitle = $prod.title
      mode         = $mode
      sidesLabel   = $sidesLabel
      qty          = $qty
      unitInr      = $calc.unitInr
      totalInr     = $totalInr
      tierLabel    = $calc.tierLabel
      createdAt    = [DateTime]::UtcNow.ToString("o")
    }

    $quotes = Read-JsonArray $QuotesFile
    $quotes.Insert(0, $quote)
    Write-JsonArray $QuotesFile $quotes

    Send-JsonResponse $Response 201 ([PSCustomObject]@{ quote = $quote })
    return
  }

  Send-JsonResponse $Response 404 ([PSCustomObject]@{ error = "API endpoint not found." })
}

function Handle-StaticRequest($Context) {
  $Request = $Context.Request
  $Response = $Context.Response

  $RelPath = [System.Uri]::UnescapeDataString($Request.Url.AbsolutePath.TrimStart('/'))
  if ([string]::IsNullOrWhiteSpace($RelPath)) {
    $RelPath = "index.html"
  }

  # Block direct HTTP access to backend internals (allow only uploaded artwork files)
  if ($RelPath -match '^backend([/\\]|$)' -and $RelPath -notmatch '^backend[/\\]uploads[/\\][^/\\]+$') {
    $Response.StatusCode = 403
    $Denied = $Utf8NoBom.GetBytes("403 Forbidden")
    $Response.ContentLength64 = $Denied.Length
    $Response.OutputStream.Write($Denied, 0, $Denied.Length)
    return
  }

  $RelPath = $RelPath.Replace('/', [System.IO.Path]::DirectorySeparatorChar)
  $TargetPath = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($RootFull, $RelPath))

  if (-not $TargetPath.StartsWith($RootFull, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $TargetPath -PathType Leaf)) {
    $Response.StatusCode = 404
    $NotFound = $Utf8NoBom.GetBytes("404 Not Found")
    $Response.ContentLength64 = $NotFound.Length
    $Response.OutputStream.Write($NotFound, 0, $NotFound.Length)
    return
  }

  $Ext = [System.IO.Path]::GetExtension($TargetPath).ToLowerInvariant()
  $Response.ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { "application/octet-stream" }
  $Response.StatusCode = 200
  $Bytes = [System.IO.File]::ReadAllBytes($TargetPath)
  $Response.ContentLength64 = $Bytes.Length
  if ($Request.HttpMethod -ne "HEAD") {
    $Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
  }
}

$Listener = $null
for ($p = $Port; $p -lt ($Port + 10); $p++) {
  $candidate = New-Object System.Net.HttpListener
  $candidate.Prefixes.Add("http://localhost:$p/")
  try {
    $candidate.Start()
    $Listener = $candidate
    $Port = $p
    break
  } catch {
    $candidate.Close()
  }
}

if ($null -eq $Listener) {
  Write-Error "Could not bind to any port from $Port to $($Port + 9)."
  exit 1
}

Write-Output "KSG Menswear backend + frontend running at http://localhost:$Port/"
Write-Output "Database folder: $DataDir"
[Console]::Out.Flush()

try {
  while ($Listener.IsListening) {
    $Context = $Listener.GetContext()
    try {
      $reqPath = $Context.Request.Url.AbsolutePath
      if ($reqPath.StartsWith("/api/") -or $reqPath -eq "/api") {
        Handle-ApiRequest $Context
      } else {
        Handle-StaticRequest $Context
      }
    } catch {
      try {
        Send-JsonResponse $Context.Response 500 ([PSCustomObject]@{ error = $_.Exception.Message })
      } catch {}
    } finally {
      try { $Context.Response.OutputStream.Close() } catch {}
    }
  }
} finally {
  $Listener.Stop()
  $Listener.Close()
}
